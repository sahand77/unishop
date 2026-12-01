import { ImageOff } from "lucide-react";

export function ProductImage({ src, title, className, loading }: {
  src: string;
  title: string;
  className?: string;
  loading?: "eager" | "lazy";
}) {
  return src ? <img src={src} alt={title} className={className} loading={loading}/>
    : <div className={`image-empty ${className || ""}`} role="img" aria-label="بدون تصویر"><ImageOff size={30}/></div>;
}
