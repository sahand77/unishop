import { currentAdmin } from "@/lib/auth";
import { storeUpload, unsupportedFormat } from "@/lib/uploads";

export async function POST(request: Request) {
  if (!(await currentAdmin())) return Response.json({ error: "ابتدا وارد پنل شوید." }, { status: 401 });
  const origin = request.headers.get("origin");
  const expected = process.env.APP_URL || new URL(request.url).origin;
  if (!origin || origin !== new URL(expected).origin) {
    return Response.json({ error: "مبدأ بارگذاری معتبر نیست." }, { status: 403 });
  }

  if (!request.body) return Response.json({ error: "فایلی انتخاب نشده است." }, { status: 400 });

  const invalidFile = () => Response.json({ error: "یک عکس یا ویدئوی معتبر انتخاب کنید." }, { status: 400 });
  let body = request.body;
  if (request.headers.get("content-type")?.split(";",1)[0].trim().toLowerCase() !== "application/octet-stream") {
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return invalidFile();
    body = file.stream();
  }

  try {
    const media = await storeUpload(body,request.signal);
    return media ? Response.json(media) : invalidFile();
  } catch (error) {
    if (error !== unsupportedFormat) throw error;
    return Response.json({ error: "فرمت‌های مجاز JPEG، PNG، WebP، MP4 و WebM هستند." }, { status: 400 });
  }
}
