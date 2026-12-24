// R2 のアクセスキーを使う。クライアントコンポーネントから誤って import したら、ビルドで止める
import "server-only";
import { AwsClient } from "aws4fetch";

/**
 * Cloudflare R2（S3 互換 API）へのサーバー側の読み書き。
 *
 * R2 には Supabase の RLS のような行ごとの権限がない。ブラウザから直接書かせず、
 * API ルートで権限を確かめてから、ここを通して保存する。設計は docs/OBJECT_STORAGE.md。
 *
 * 環境変数がそろっていないときは getR2() が null を返す（呼び出し側は Supabase Storage のまま動く）。
 */

export type R2Bucket = "public" | "private";

export type R2Config = {
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  buckets: Record<R2Bucket, string>;
  /** 公開バケットの配信 URL（末尾の / なし）。例: https://media.nicchyo.jp */
  publicBaseUrl: string;
};

/** 公開側は中身が変わるとキーも変わるので、1年キャッシュしてよい */
export const IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable";
/** 非公開側は R2 に直接届くことはないが、念のため共有キャッシュに残さない */
export const PRIVATE_CACHE_CONTROL = "private, no-store";

function trimSlash(value: string) {
  return value.replace(/\/+$/, "");
}

export function readR2Config(env: Record<string, string | undefined> = process.env): R2Config | null {
  const accountId = env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim();
  const publicBucket = env.R2_PUBLIC_BUCKET?.trim();
  const privateBucket = env.R2_PRIVATE_BUCKET?.trim();
  const publicBaseUrl = env.R2_PUBLIC_BASE_URL?.trim();
  // ローカル確認用（MinIO など S3 互換のストレージ）。本番では設定しない
  const endpoint = env.R2_ENDPOINT?.trim() || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : "");
  if (!endpoint || !accessKeyId || !secretAccessKey || !publicBucket || !privateBucket || !publicBaseUrl) return null;
  return {
    endpoint: trimSlash(endpoint),
    accessKeyId,
    secretAccessKey,
    buckets: { public: publicBucket, private: privateBucket },
    publicBaseUrl: trimSlash(publicBaseUrl),
  };
}

function encodeKey(key: string) {
  if (!key || key.startsWith("/") || key.split("/").some((part) => part === "" || part === "." || part === "..")) {
    throw new Error("invalid object key");
  }
  return key.split("/").map(encodeURIComponent).join("/");
}

function decodeXml(value: string) {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/** put の ifNoneMatch で、同じキーにすでにファイルがあったとき */
export class R2ObjectExistsError extends Error {
  constructor() {
    super("R2 object already exists");
  }
}

export class R2Storage {
  private readonly client: AwsClient;
  // 引数に readonly を付ける書き方は使わない（scripts/copy-media-to-r2.mjs が、型を取り除くだけの Node で直接読み込む）
  readonly config: R2Config;

  constructor(config: R2Config) {
    this.config = config;
    this.client = new AwsClient({
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      service: "s3",
      region: "auto",
      retries: 2,
    });
  }

  private url(bucket: R2Bucket, key?: string, query?: Record<string, string>) {
    const base = `${this.config.endpoint}/${encodeURIComponent(this.config.buckets[bucket])}`;
    const url = new URL(key === undefined ? `${base}/` : `${base}/${encodeKey(key)}`);
    for (const [name, value] of Object.entries(query ?? {})) url.searchParams.set(name, value);
    return url.toString();
  }

  /** 公開バケットのファイルの配信 URL */
  publicUrl(key: string) {
    return `${this.config.publicBaseUrl}/${encodeKey(key)}`;
  }

  /** 配信 URL から公開バケットのキーを取り出す。別のホストや不正なパスなら null */
  publicKeyFromUrl(value: string): string | null {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      return null;
    }
    const base = new URL(`${this.config.publicBaseUrl}/`);
    if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return null;
    try {
      const key = decodeURIComponent(url.pathname.slice(base.pathname.length));
      encodeKey(key);
      return key;
    } catch {
      return null;
    }
  }

  async put(
    bucket: R2Bucket,
    key: string,
    body: Blob | ArrayBuffer | Uint8Array,
    options: { contentType: string; cacheControl?: string; ifNoneMatch?: boolean },
  ): Promise<void> {
    const response = await this.client.fetch(this.url(bucket, key), {
      method: "PUT",
      body: body as BodyInit,
      headers: {
        "Content-Type": options.contentType,
        "Cache-Control": options.cacheControl ?? (bucket === "public" ? IMMUTABLE_CACHE_CONTROL : PRIVATE_CACHE_CONTROL),
        // まだ無いときだけ置く（同じキーにすでにあれば 412）
        ...(options.ifNoneMatch ? { "If-None-Match": "*" } : {}),
      },
    });
    if (response.status === 412 && options.ifNoneMatch) throw new R2ObjectExistsError();
    if (!response.ok) throw new Error(`R2 put failed: ${response.status}`);
  }

  /** ファイルを取り出す。無ければ null */
  async get(bucket: R2Bucket, key: string): Promise<{ body: Blob; contentType: string } | null> {
    const response = await this.client.fetch(this.url(bucket, key), { method: "GET" });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`R2 get failed: ${response.status}`);
    const body = await response.blob();
    return { body, contentType: response.headers.get("Content-Type") ?? body.type };
  }

  /**
   * 署名付きの読み出し URL（有効期間つき）。非公開バケットの写真を、閲覧を認めた人のブラウザに直接渡すときに使う。
   * URL は R2 のエンドポイント（{アカウント}.r2.cloudflarestorage.com）を指す
   */
  async presignGet(bucket: R2Bucket, key: string, expiresSeconds: number): Promise<string> {
    const url = new URL(this.url(bucket, key));
    url.searchParams.set("X-Amz-Expires", String(Math.floor(expiresSeconds)));
    const signed = await this.client.sign(url.toString(), { method: "GET", aws: { signQuery: true } });
    return signed.url;
  }

  /** 消す。もともと無いファイルでもエラーにしない */
  async delete(bucket: R2Bucket, key: string): Promise<void> {
    const response = await this.client.fetch(this.url(bucket, key), { method: "DELETE" });
    if (!response.ok && response.status !== 404) throw new Error(`R2 delete failed: ${response.status}`);
  }

  async deleteMany(bucket: R2Bucket, keys: readonly string[]): Promise<void> {
    for (const key of keys) await this.delete(bucket, key);
  }

  /** 先頭が prefix のキーをすべて返す（1000件ずつたどる） */
  async list(bucket: R2Bucket, prefix: string): Promise<string[]> {
    return (await this.listObjects(bucket, prefix)).map((object) => object.key);
  }

  /** 先頭が prefix のオブジェクトを、キーと最終更新時刻つきですべて返す */
  async listObjects(bucket: R2Bucket, prefix: string): Promise<R2ObjectSummary[]> {
    const objects: R2ObjectSummary[] = [];
    let token: string | undefined;
    do {
      const query: Record<string, string> = { "list-type": "2", prefix };
      if (token) query["continuation-token"] = token;
      const response = await this.client.fetch(this.url(bucket, undefined, query), { method: "GET" });
      if (!response.ok) throw new Error(`R2 list failed: ${response.status}`);
      const xml = await response.text();
      for (const match of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
        const key = /<Key>([\s\S]*?)<\/Key>/.exec(match[1])?.[1];
        if (key === undefined) continue;
        const modified = /<LastModified>([\s\S]*?)<\/LastModified>/.exec(match[1])?.[1];
        objects.push({ key: decodeXml(key), lastModified: modified ? new Date(modified) : null });
      }
      const truncated = /<IsTruncated>true<\/IsTruncated>/.test(xml);
      token = truncated ? decodeXml(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/.exec(xml)?.[1] ?? "") : undefined;
      if (truncated && !token) throw new Error("R2 list returned no continuation token");
    } while (token);
    return objects;
  }
}

export type R2ObjectSummary = { key: string; lastModified: Date | null };

/** 環境変数から R2 の読み書きを作る。未設定なら null */
export function getR2(env: Record<string, string | undefined> = process.env): R2Storage | null {
  const config = readR2Config(env);
  return config ? new R2Storage(config) : null;
}
