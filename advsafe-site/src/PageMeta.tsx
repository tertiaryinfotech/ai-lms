import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { PAGE_META } from "./seoMeta";

// The client's own page titles and search descriptions (seoMeta.ts). A blog article sets its own title when it loads.
const DEFAULT_TITLE = "Advance Safe Consultants";

function setDescription(text: string) {
  let tag = document.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (!tag) {
    tag = document.createElement("meta");
    tag.name = "description";
    document.head.appendChild(tag);
  }
  tag.content = text;
}

export function PageMeta() {
  const { pathname } = useLocation();
  useEffect(() => {
    const entry = PAGE_META[pathname];
    if (entry) {
      document.title = entry.title;
      setDescription(entry.description);
    } else if (!pathname.startsWith("/blog/")) {
      document.title = DEFAULT_TITLE;
    }
  }, [pathname]);
  return null;
}
