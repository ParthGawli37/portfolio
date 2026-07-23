import { useEffect } from "react";
import { usePortfolioData } from "./usePortfolioData";

function setMeta(name: string, content: string, attr: "name" | "property" = "name") {
  let el = document.querySelector(`meta[${attr}="${name}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, name);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

export function useSeo() {
  const { seo } = usePortfolioData();

  useEffect(() => {
    document.title = seo.title;
    setMeta("description", seo.description);
    setMeta("keywords", seo.keywords.join(", "));
    setMeta("og:title", seo.title, "property");
    setMeta("og:description", seo.description, "property");
    if (seo.ogImage) setMeta("og:image", seo.ogImage, "property");
  }, [seo]);
}
