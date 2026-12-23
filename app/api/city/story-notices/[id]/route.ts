import { updateStaffStoryNotice } from "@/lib/story/staffNotices.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return updateStaffStoryNotice(request, params);
}
