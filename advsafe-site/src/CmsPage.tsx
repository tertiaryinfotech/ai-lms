import { Fragment, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { CmsBlock, CmsPage as CmsPageData } from "./data/cmsPages";

const isIcon = (src: string) => /icon/i.test(src);

// Links the client puts on words inside list items and fact lines (client course pages).
const CLIENT = "https://www.advancesafe.com.sg/courses/";
const SHARED_LINKS: [string, string][] = [
  ["LTA Compliance", "https://www.lta.gov.sg/content/dam/ltagov/industry_innovations/industry_matters/development_construction_resources/Street_Work_Proposals/codes_of_practice/COP_Traffic_Control_at_Work_Zone_July_2019_Edition.pdf"],
  ["Basic Traffic Control Course", CLIENT + "btcc-traffic-control-courses-for-workers/"],
  ["Traffic Manager Course", CLIENT + "tcmc-traffic-control-manager-course/"],
  ["Traffic Supervisor Course", CLIENT + "tcsc-traffic-control-supervisor-course/"],
  ["National Registry of Coaches (NROC)", "https://coachsg.sportsingapore.gov.sg/nroc"],
];
const COURSE_LINKS: Record<string, [string, string][]> = {
  "course-basic-cardiac-life-support-refresher-bcls": [["Full Course available", CLIENT + "basic-cardiac-life-support-bcls/"]],
  "course-child-first-aid-cfa": [["Refresher Course available", CLIENT + "child-first-aid-refresher-cfa/"]],
  "course-child-first-aid-refresher-cfa": [["Full Course available", CLIENT + "child-first-aid-cfa/"]],
  "course-occupational-first-aid-refresher-ofac": [["Full Course available", CLIENT + "occupational-first-aid-ofac/"]],
  "course-standard-first-aid-refresher-sfa": [["Full Course available", CLIENT + "standard-first-aid-sfa/"]],
  "course-standard-first-aid-sfa": [["Refresher Course available", CLIENT + "standard-first-aid-refresher-sfa/"]],
};
const linkText = (t: string, slug: string) => {
  const hit = [...(COURSE_LINKS[slug] ?? []), ...SHARED_LINKS].find(([text]) => t.includes(text));
  if (!hit) return t;
  const [text, href] = hit;
  const at = t.indexOf(text);
  return <>{t.slice(0, at)}<a href={href}>{text}</a>{t.slice(at + text.length)}</>;
};

// Renders one of the client's inner pages (copied from advancesafe.com.sg in data/cmsPages.ts):
// banner with breadcrumb, then the text, lists and photos in page order.
//  - an icon followed by a heading (h4) and text is a feature card (About "Enhance Your Safety Skills");
//  - an icon followed by a heading (h2) is a centred card with the text under it (About Mission / Vision);
//  - a photo followed by a heading is shown beside its text (About "Who We Are").
export function CmsPage({ slug, page, banner, after, footer, intro, mapSlot }: { slug: string; page: CmsPageData; banner?: string; after?: ReactNode; footer?: ReactNode; intro?: ReactNode; mapSlot?: ReactNode }) {
  let blocks: CmsBlock[] = page.blocks;
  // The first list on every client page is the breadcrumb ("Home", page name), shown in the banner.
  if (blocks[0] && blocks[0][0] === "ul") blocks = blocks.slice(1);
  // The enquiry band at the foot of the page is rendered by the site (footer prop), not from the text.
  blocks = blocks.filter((b, i) => !(b[0] === "h2" && /^Reach Out Today/.test(b[1] as string)) && !(i > 0 && blocks[i - 1][0] === "h2" && /^Reach Out Today/.test(blocks[i - 1][1] as string)));
  // Some client lists repeat a paragraph that follows them; drop those duplicates.
  const allText = blocks.filter((b) => b[0] === "p").map((b) => b[1] as string).join(" ");
  // A list item can start with a label that is only a heading in the text ("Mission We constantly...").
  blocks = blocks.filter((b) => b[0] !== "ul" || !(b[1] as string[]).every((t) => allText.includes(t.replace(/^\S+\s+/, ""))));
  // A list holding an accordion copy (an item with several questions) is dropped with it.
  blocks = blocks.filter((b) => b[0] !== "ul" || !(b[1] as string[]).some((t) => (t.match(/\?/g) || []).length > 1));

  const out: ReactNode[] = [];
  let eyebrowDone = false;
  let splitCount = 0;
  const eyebrowLabel = slug === "about" ? "About Us" : slug === "wsh-services" ? "WSH Services" : "";
  let introDone = false;
  let features: ReactNode[] = [];
  const flushFeatures = (key: number) => {
    if (features.length) out.push(<div key={"f" + key} className="cms-features">{features}</div>);
    features = [];
  };
  // Text blocks after a heading, up to the next heading, photo or icon.
  const textUntilHeading = (from: number) => {
    const items: CmsBlock[] = [];
    let j = from;
    while (j < blocks.length && !["h2", "h3", "h4", "h5", "img"].includes(blocks[j][0])) { items.push(blocks[j]); j++; }
    return { items, next: j };
  };
  // A list item that holds a question and its answer ("Is it mandatory? Yes. ...") is shown as a heading and a paragraph.
  const renderList = (items: string[], key: string): ReactNode[] => {
    const nodes: ReactNode[] = [];
    let run: string[] = [];
    const flush = (n: number) => {
      if (run.length) nodes.push(<ul key={`${key}-ul${n}`} className={"cms-list" + (slug === "wsh-services" || slug === "join-us" || slug.startsWith("course-") ? " cms-arrows" : "")}>{run.map((t, j) => <li key={j}>{linkText(t, slug)}</li>)}</ul>);
      run = [];
    };
    items.forEach((t, n) => {
      // An item holding several questions is a copy of the accordion text, which is already shown below.
      if ((t.match(/\?/g) || []).length > 1) return;
      const q = t.match(/^(.*?\?)\s+([\s\S]*)$/);
      if (q) { flush(n); nodes.push(<h3 key={`${key}-q${n}`} className="cms-q">{q[1]}</h3>, <p key={`${key}-a${n}`}>{q[2]}</p>); }
      else run.push(t);
    });
    flush(items.length);
    return nodes;
  };
  const renderText = (items: CmsBlock[], key: number) =>
    items.map(([tag, value], k) =>
      tag === "ul" ? renderList(value as string[], `${key}-${k}`) : <p key={`${key}-${k}`}>{value as string}</p>,
    );

  for (let i = 0; i < blocks.length; i++) {
    const [tag, value] = blocks[i];
    const next = blocks[i + 1];

    // Location directions (client site): a numbered cab card, a 2x2 grid of step photos with captions
    // and a numbered MRT & Bus card beside them.
    if (slug === "location" && tag === "h2" && /^Cab \/ Own/.test(value as string)) {
      flushFeatures(i);
      const cabSteps: string[] = [];
      let j = i + 1;
      while (j < blocks.length && blocks[j][0] === "p") { cabSteps.push(blocks[j][1] as string); j++; }
      while (j < blocks.length && blocks[j][0] === "iframe") j++;
      const photos: { src: string; cap: string }[] = [];
      while (j < blocks.length && blocks[j][0] !== "h2") {
        if (blocks[j][0] === "img") photos.push({ src: blocks[j][1] as string, cap: "" });
        else if (blocks[j][0] === "p" && photos.length) photos[photos.length - 1].cap = blocks[j][1] as string;
        j++;
      }
      let mrtTitle = "";
      const mrtSteps: string[] = [];
      if (blocks[j] && blocks[j][0] === "h2") { mrtTitle = blocks[j][1] as string; j++; }
      while (j < blocks.length && blocks[j][0] === "p") { mrtSteps.push(blocks[j][1] as string); j++; }
      out.push(
        <div key={i} className="cms-dir">
          <div className="cms-dir-card">
            <h3>{value as string}</h3>
            <ol className="cms-steps">{cabSteps.map((t, k) => <li key={k}>{t}</li>)}</ol>
          </div>
          {mapSlot}
          <div className="cms-dir-photos">
            {photos.map((ph, k) => (
              <figure key={k}>
                <span className="cms-badge">{k + 1}</span>
                <img src={ph.src} alt="" loading="lazy" />
                {ph.cap && <figcaption>{ph.cap}</figcaption>}
              </figure>
            ))}
          </div>
          {mrtTitle && (
            <div className="cms-dir-card cms-dir-mrt">
              <h3>{mrtTitle}</h3>
              <ol className="cms-steps">{mrtSteps.map((t, k) => <li key={k}>{t}</li>)}</ol>
            </div>
          )}
        </div>,
      );
      i = j - 1;
      continue;
    }

    if (tag === "img" && (isIcon(value as string) || /\.png$/i.test(value as string)) && next && (next[0] === "h4" || next[0] === "h5")) {
      const text = blocks[i + 2] && blocks[i + 2][0] === "p" ? (blocks[i + 2][1] as string) : "";
      features.push(
        <div key={i} className="cms-feature">
          <img src={value as string} alt="" width={64} height={64} />
          <h3>{next[1] as string}</h3>
          {text && <p>{text}</p>}
        </div>,
      );
      i += text ? 2 : 1;
      continue;
    }

    if (tag === "img" && isIcon(value as string) && next && next[0] === "h2") {
      flushFeatures(i);
      const { items, next: end } = textUntilHeading(i + 2);
      out.push(
        <div key={i} className="cms-card">
          <img src={value as string} alt="" width={64} height={64} />
          <h3>{next[1] as string}</h3>
          {renderText(items, i)}
        </div>,
      );
      i = end - 1;
      continue;
    }

    // Consecutive photos are shown as one gallery (About Location: one large photo and three smaller).
    if (tag === "img" && !isIcon(value as string) && next && next[0] === "img" && !isIcon(next[1] as string)) {
      flushFeatures(i);
      const srcs: string[] = [value as string];
      let j = i + 1;
      while (j < blocks.length && blocks[j][0] === "img" && !isIcon(blocks[j][1] as string)) { srcs.push(blocks[j][1] as string); j++; }
      out.push(<div key={i} className="cms-gallery">{srcs.map((s, k) => <img key={k} src={s} alt="" loading="lazy" />)}</div>);
      i = j - 1;
      continue;
    }

    // A photo followed by icon cards (About "Mission" and "Vision") sits beside them on a light band.
    if (tag === "img" && !isIcon(value as string) && next && next[0] === "img" && isIcon(next[1] as string)) {
      flushFeatures(i);
      const cards: ReactNode[] = [];
      let j = i + 1;
      while (j < blocks.length && blocks[j][0] === "img" && isIcon(blocks[j][1] as string)) {
        const head = blocks[j + 1];
        const body: CmsBlock[] = [];
        let k = j + 2;
        while (k < blocks.length && !["h2", "h3", "h4", "h5", "img"].includes(blocks[k][0])) { body.push(blocks[k]); k++; }
        cards.push(
          <div key={j} className="cms-mv">
            <img src={blocks[j][1] as string} alt="" width={56} height={56} />
            <div>
              <h3>{head[1] as string}</h3>
              {renderText(body, j)}
            </div>
          </div>,
        );
        j = k;
      }
      out.push(
        <div key={i} className="cms-band">
          <figure className="cms-img"><img src={value as string} alt="" loading="lazy" /></figure>
          <div className="cms-band-text">{cards}</div>
        </div>,
      );
      i = j - 1;
      continue;
    }

    if (tag === "img" && !isIcon(value as string) && next && next[0] === "h2") {
      flushFeatures(i);
      const { items, next: end } = textUntilHeading(i + 2);
      const splitNo = splitCount++;
      // On About and WSH Services the first photo sits to the right of its text, as on the client site;
      // the second WSH block is a light band with the photo on the left.
      const textFirst = splitNo === 0 && (slug === "about" || slug === "wsh-services");
      const figure = <figure className="cms-img"><img src={value as string} alt="" loading="lazy" /></figure>;
      const text = (
        <div className="cms-split-text">
          {eyebrowLabel && !eyebrowDone && (eyebrowDone = true) && <p className="cms-eyebrow">{eyebrowLabel}</p>}
          <h2>{next[1] as string}</h2>
          {renderText(items, i)}
        </div>
      );
      out.push(
        <div key={i} className={"cms-split" + (textFirst ? " cms-split-rev" : "") + (slug === "wsh-services" && splitNo === 1 ? " cms-split-band" : "")}>
          {textFirst ? <>{text}{figure}</> : <>{figure}{text}</>}
        </div>,
      );
      i = end - 1;
      continue;
    }

    if (tag === "img" && isIcon(value as string)) continue;
    flushFeatures(i);
    if (tag === "img") out.push(<figure key={i} className="cms-img"><img src={value as string} alt="" loading="lazy" /></figure>);
    else if (tag === "h2" && /^\d+\./.test(value as string)) out.push(<h3 key={i} className="cms-q">{value as string}</h3>);
    else if (tag === "h2") out.push(<h2 key={i}>{value as string}</h2>);
    else if (tag === "h5") out.push(<h3 key={i} className={"cms-h5" + (value === "Course Overview" || value === "Course Outline" ? " cms-centre" : "")}>{value as string}</h3>);
    else if (tag === "h3" || tag === "h4") out.push(<h3 key={i}>{value as string}</h3>);
    else if (tag === "p") out.push(<p key={i}>{value as string}</p>);
    else if (tag === "ul" && (value as string[]).length === 1 && /^\d{1,2} \w{3,9} \d{4}$/.test((value as string[])[0])) out.push(<p key={i} className="cms-date">{(value as string[])[0]}</p>);
    else if (tag === "ul" && slug === "location") out.push(<p key={i} className="cms-address">{(value as string[]).join("  ·  ")}</p>);
    else if (tag === "ul") {
      // Course facts: the label before the colon is bold, as on the client site ("Course Code:", "Course Duration:").
      const listNodes = intro && slug.startsWith("course-")
        ? [<ul key={"facts-ul" + i} className="cms-list cms-arrows">{(value as string[]).map((t, j) => {
            const m = t.match(/^([^:]{1,40}):\s*([\s\S]*)$/);
            return <li key={j}>{m ? <><strong>{m[1].trimEnd()}:</strong> {m[2]}</> : linkText(t, slug)}</li>;
          })}</ul>]
        : renderList(value as string[], String(i));
      // The course buttons sit beside the first list of facts (facts left, buttons right), as on the client site.
      if (intro && !introDone) { introDone = true; out.push(<div key={"facts" + i} className="cms-facts-row"><div>{listNodes}</div><div className="cms-facts-cta">{intro}</div></div>); }
      else out.push(<Fragment key={i}>{listNodes}</Fragment>);
    }
  }
  flushFeatures(blocks.length);

  return (
    <>
      <section className="legal-hero" style={{ backgroundImage: `url(${banner ?? (page.banner || "/images/inner-banner.jpg")})` }}>
        <div className="legal-hero-inner">
          <h1>{page.title.replace(/^bizSAFE/, "BizSAFE")}</h1>
          <p className="legal-crumbs"><Link to="/">Home</Link> <span className="sep">/</span> <strong>{slug.startsWith("course-") ? "Our Courses" : page.title}</strong></p>
        </div>
      </section>
      <section className="legal-body">
        <div className={"legal-inner cms-inner cms-page-" + slug + (slug === "faq" ? " cms-faq" : "")}>
          {out.map((node, k) => <Fragment key={k}>{node}</Fragment>)}
          {after}
        </div>
      </section>
      {footer}
    </>
  );
}
