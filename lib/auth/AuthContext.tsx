"use client";

import { resolveAvatarUrl, resolveDisplayName } from "./displayName";
import React, { createContext, useContext, useEffect, useRef, useState, ReactNode } from "react";
import type { User, UserRole, PermissionCheck } from "./types";
import type { SupabaseClient, User as SupabaseUser } from "@supabase/supabase-js";
import { fetchShopMembership, ShopMembershipLookupError } from "@/lib/vendor/shopMembership";
import { hasShopPermission, type ShopMembership, type ShopPermission } from "@/lib/vendor/shopPermissions";
import { useRouter } from "next/navigation";

type BrowserSupabase = ReturnType<(typeof import("@/utils/supabase/client"))["createClient"]>;

// Supabase のライブラリ（圧縮後で約60KB）は、ログイン状態を確かめるまで要らない。
// 静的に import すると全ページの最初の JS に入り、地図など表示に必要な JS と
// 回線を取り合うため、使う直前に読み込む（読み込みは1回だけ）
let supabasePromise: Promise<BrowserSupabase> | null = null;
function loadSupabase(): Promise<BrowserSupabase> {
  supabasePromise ??= import("@/utils/supabase/client")
    .then((mod) => mod.createClient())
    .catch((err: unknown) => {
      // 読み込みに失敗したら次の呼び出しで取り直せるようにする
      supabasePromise = null;
      throw err;
    });
  return supabasePromise;
}

interface AuthContextType {
  isLoggedIn: boolean;
  user: User | null;
  loginWithCredentials: (
    identifier: string,
    password: string,
    captchaToken?: string
  ) => Promise<User | null>;
  /** 保存できたら true。失敗したら false（画面で知らせられるように） */
  updateProfile: (updates: Pick<User, "name" | "email" | "phone" | "avatarUrl">) => Promise<boolean>;
  logout: () => Promise<void>;
  isLoading: boolean;
  permissions: PermissionCheck;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function normalizeRole(value?: string | null): UserRole {
  if (value === "admin") return "admin";
  if (value === "moderator") return "moderator";
  if (value === "city_official") return "city_official";
  if (value === "vendor") return "vendor";
  return "general_user";
}

/**
 * Supabase のユーザーを画面用の User にする。出店者なら所属店舗（shop_members）も読む。
 * previous に同じアカウントの前の User を渡すと、所属店舗は取り直さずに使い回す
 * （タブに戻るたびの SIGNED_IN や、プロフィールの保存で、毎回読み直さない。読み直しが失敗して出店者画面がエラーになるのも防ぐ）。
 */
async function mapSupabaseUserWithVendorId(user: SupabaseUser, supabase: BrowserSupabase, previous?: User | null): Promise<User> {
  const appMeta = user.app_metadata as { role?: string; provider?: string } | undefined;
  const userMeta = user.user_metadata as {
    role?: string;
    phone?: string;
  } | undefined;

  const role = normalizeRole(appMeta?.role);
  const name = resolveDisplayName(user, "user");
  const avatarUrl = resolveAvatarUrl(user);
  const provider = appMeta?.provider ?? "email";
  const phone = userMeta?.phone;

  // 所属店舗は shop_members から取得する（user_metadata は改ざん可能なため使用しない）。
  // 店舗の ID（vendors.id）はアカウントの ID と別なので、user.id を店舗 ID として使わないこと
  let vendorId: string | undefined = undefined;
  let shopMembership: ShopMembership | undefined = undefined;
  let shopMembershipLookupFailed = false;
  const reusable =
    previous && previous.id === user.id && previous.role === "vendor" && previous.shopMembership && !previous.shopMembershipLookupFailed;
  if (role === "vendor" && reusable) {
    vendorId = previous.vendorId;
    shopMembership = previous.shopMembership;
  } else if (role === "vendor" && user.id) {
    try {
      const membership = await fetchShopMembership(supabase as unknown as SupabaseClient, user.id);
      if (membership) {
        vendorId = membership.vendorId;
        shopMembership = { role: membership.role, permissions: membership.permissions };
      }
    } catch (err) {
      // 通信などの一時的な失敗。「店舗に入っていない」と取り違えないよう印を付ける（権限は付けない）
      if (!(err instanceof ShopMembershipLookupError)) throw err;
      shopMembershipLookupFailed = true;
    }
  }

  return {
    id: user.id,
    name,
    email: user.email ?? "",
    phone,
    avatarUrl,
    role,
    vendorId,
    shopMembership,
    shopMembershipLookupFailed: shopMembershipLookupFailed || undefined,
    provider,
  };
}

/** 画面に関わる中身が同じか。同じなら前の User をそのまま使い、フォームの初期化などを起こさない */
function isSameUser(a: User | null, b: User | null): boolean {
  if (!a || !b) return a === b;
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.email === b.email &&
    a.phone === b.phone &&
    a.avatarUrl === b.avatarUrl &&
    a.role === b.role &&
    a.vendorId === b.vendorId &&
    a.provider === b.provider &&
    !!a.shopMembershipLookupFailed === !!b.shopMembershipLookupFailed &&
    a.shopMembership?.role === b.shopMembership?.role &&
    (a.shopMembership?.permissions ?? []).join(",") === (b.shopMembership?.permissions ?? []).join(",")
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const supabaseRef = useRef<BrowserSupabase | null>(null);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [user, setUserState] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  // いまの User（非同期の処理の中から、前の値を見るため）
  const userRef = useRef<User | null>(null);
  // ログイン状態の変化の通し番号。遅れて終わった古い処理が、新しい状態（ログアウトなど）を上書きしないようにする
  const authSeqRef = useRef(0);

  const setUser = (next: User | null) => {
    const kept = isSameUser(userRef.current, next) ? userRef.current : next;
    userRef.current = kept;
    setUserState(kept);
  };

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;

    const init = async () => {
      if (!supabaseRef.current) {
        try {
          supabaseRef.current = await loadSupabase();
        } catch {
          if (active) setIsLoading(false);
          return;
        }
      }

      const supabase = supabaseRef.current;
      if (!supabase) return;

      const seq = ++authSeqRef.current;
      try {
        // getSession() はサーバー検証なし。getUser() でサーバーサイド検証を行う
        const { data, error } = await supabase.auth.getUser();
        // 未ログイン状態では "Auth session missing!" が返るが、これは異常系ではない
        if (error && error.name !== "AuthSessionMissingError") {
          console.error("[AuthContext] getUser failed:", error.message);
        }
        if (!active) return;
        if (data.user) {
          const mapped = await mapSupabaseUserWithVendorId(data.user, supabase);
          // 待っている間に、購読側でログアウトなどが反映されていたら上書きしない
          if (!active || seq !== authSeqRef.current) return;
          setUser(mapped);
          setIsLoggedIn(true);
        } else if (seq === authSeqRef.current) {
          setUser(null);
          setIsLoggedIn(false);
        }
      } catch (err) {
        // 最初の確認に失敗しても、下の購読は行う（他のタブでのログイン・ログアウトを反映するため）
        console.error("[AuthContext] init failed:", err);
      } finally {
        if (active) setIsLoading(false);
      }
      if (!active) return;

      const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
        if (!active) return;
        // INITIAL_SESSION は getUser() で処理済みのためスキップ（未検証ローカルトークンによる上書きを防ぐ）
        if (event === "INITIAL_SESSION") return;
        const eventSeq = ++authSeqRef.current;
        if (session?.user) {
          // タブに戻るたびに SIGNED_IN が来る。同じアカウントなら所属店舗は読み直さず、中身が同じなら User も差し替えない
          mapSupabaseUserWithVendorId(session.user, supabase, userRef.current).then((mapped) => {
            if (!active || eventSeq !== authSeqRef.current) return;
            setUser(mapped);
            setIsLoggedIn(true);
          }).catch((err) => {
            console.error("[AuthContext] mapSupabaseUserWithVendorId failed:", err);
          });
        } else {
          setUser(null);
          setIsLoggedIn(false);
        }
      });

      unsubscribe = () => sub.subscription.unsubscribe();
      // cleanup が先に走っていた場合は即座に解除する
      if (!active) unsubscribe();
    };

    init();
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  const permissions: PermissionCheck = {
    isAdmin: user?.role === "admin",
    isModerator: user?.role === "admin" || user?.role === "moderator",
    isCityOfficial: user?.role === "city_official",
    isVendor: user?.role === "vendor",
    isGeneralUser: user?.role === "general_user",

    canEditShop: (shopVendorId: string) => {
      if (user?.role === "admin") return true;
      if (user?.role === "vendor" && user.vendorId === shopVendorId) return true;
      return false;
    },

    canShop: (permission: ShopPermission) =>
      user?.role === "vendor" && hasShopPermission(user.shopMembership, permission),

    canManageAllShops: user?.role === "admin",
    canModerateContent: user?.role === "admin" || user?.role === "moderator",
  };

  const loginWithCredentials = async (
    identifier: string,
    password: string,
    captchaToken?: string
  ) => {
    const email = identifier.trim();
    const supabase = supabaseRef.current ?? (await loadSupabase());
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
      options: captchaToken ? { captchaToken } : undefined,
    });
    if (error || !data.user) return null;
    authSeqRef.current++;
    const mapped = await mapSupabaseUserWithVendorId(data.user, supabase);
    setUser(mapped);
    setIsLoggedIn(true);
    return mapped;
  };

  const updateProfile = async (updates: Pick<User, "name" | "email" | "phone" | "avatarUrl">): Promise<boolean> => {
    if (!user) return false;
    const payload: { data?: Record<string, string>; email?: string } = {
      data: {
        // name / avatar_url は Google ログインのたびに上書きされるので、本人が変えた値は専用のキーに入れる（lib/auth/displayName.ts）
        display_name: updates.name,
        avatarUrl: updates.avatarUrl ?? "",
        phone: updates.phone ?? "",
      },
    };
    if (updates.email && updates.email !== user.email) {
      payload.email = updates.email;
    }
    const supabase = supabaseRef.current ?? (await loadSupabase());
    const { data, error } = await supabase.auth.updateUser(payload);
    if (error || !data.user) return false;
    // 所属店舗はプロフィールの保存では変わらないので、取り直さない
    setUser(await mapSupabaseUserWithVendorId(data.user, supabase, userRef.current));
    return true;
  };

  const logout = async () => {
    const supabase = supabaseRef.current ?? (await loadSupabase());
    await supabase.auth.signOut();
    authSeqRef.current++;
    setUser(null);
    setIsLoggedIn(false);
    // クライアントに残っているページ内容（next.config.js の staleTimes）を捨てる。
    // これをしないと、ログイン中に描かれたサーバー側の内容が
    // ログアウト後の画面移動でそのまま出てしまうことがある
    router.refresh();
  };

  return (
    <AuthContext.Provider
      value={{
        isLoggedIn,
        user,
        loginWithCredentials,
        updateProfile,
        logout,
        isLoading,
        permissions,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
