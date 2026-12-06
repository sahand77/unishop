import { rebuildMediaIndex } from "../lib/media-index";
import { uploadsDir } from "../lib/uploads";

rebuildMediaIndex(uploadsDir());
console.log("ایندکس رسانه‌ها بازسازی شد.");
