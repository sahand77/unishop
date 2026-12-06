export const seoTitleLimit = 150;
export const seoDescriptionLimit = 500;

export function productSearchMetadata(title: string, description: string, name: string, seoTitle = "", seoDescription = "") {
  const summary = description.trim().replace(/\s+/g, " ");
  return {
    title: seoTitle.trim() || title,
    description: seoDescription.trim() || (summary.length > 180
      ? summary.slice(0, 180).replace(/\s+\S*$/, "") + "…"
      : summary || `مشخصات، قیمت و موجودی ${title} در ${name}.`),
  };
}

export function normalizeProductText(value: string) {
  return value.normalize("NFKC").toLocaleLowerCase("fa")
    .replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/\u200c/g, " ").replace(/\s+/g, " ").trim();
}

export function categorySpecifications(value = "") {
  return [...new Set(value.split(/[,،\n]+/).map(spec => spec.trim()).filter(Boolean))];
}

export function missingSpecifications(specs: string[], text: string, attributes: { name: string; values: unknown[] }[]) {
  const source = normalizeProductText(text);
  return specs.filter(spec => {
    const name = normalizeProductText(spec);
    return !attributes.some(attribute => attribute.values.length && normalizeProductText(attribute.name) === name)
      && !source.includes(name);
  });
}
