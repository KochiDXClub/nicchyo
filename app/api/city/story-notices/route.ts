import { createStaffStoryNotice, listStaffStoryNotices } from "@/lib/story/staffNotices.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return listStaffStoryNotices();
}

export async function POST(request: Request) {
  return createStaffStoryNotice(request);
}
