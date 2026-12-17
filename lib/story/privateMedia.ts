export const STORY_ARCHIVE_BUCKET = "story-archive-images";

export function storyMediaPath(id: string) {
  return `/api/stories/media/${id}`;
}

/** 非公開にしたら次の取得を止められるよう、Next画像変換のキャッシュに入れない。 */
export function isPrivateStoryImage(src: string | null | undefined) {
  return typeof src === "string" && src.startsWith(storyMediaPath(""));
}
