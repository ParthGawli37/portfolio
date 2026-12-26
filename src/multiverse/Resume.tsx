import { useEffect, useRef, useState } from "react";
import type { Sheet } from "./pdf";
import "./resume.css";

interface Props {
  file: string;
  email: string;
  onClose: () => void;
}

/** Inside another page, such as the demo, the browser may refuse to open or save a PDF. */
const framed = window.self !== window.top;

/** The resume, page by page, on top of wherever the visitor is. */
export default function Resume({ file, email, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [sheets, setSheets] = useState<Sheet[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [large, setLarge] = useState(false);

  useEffect(() => {
    const box = dialog.current;
    if (box && !box.open) box.showModal();
    let live = true;
    import("./pdf")
      .then(({ drawPdf }) => drawPdf(file))
      .then(
        (drawn) => live && setSheets(drawn),
        (error) => {
          console.error(error);
          if (live) setFailed(true);
        },
      );
    return () => {
      live = false;
    };
  }, [file]);

  return (
    <dialog ref={dialog} className="cv" aria-labelledby="cv-title" onClose={onClose} onClick={(e) => e.target === dialog.current && dialog.current.close()}>
      <header>
        <h2 id="cv-title">Resume</h2>
        {sheets && (
          <button className="cv-zoom" aria-pressed={large} onClick={() => setLarge(!large)}>
            {large ? "Zoom out" : "Zoom in"}
          </button>
        )}
        {!framed && (
          <a href={file} download>
            Download
          </a>
        )}
        <button onClick={() => dialog.current?.close()}>Close</button>
      </header>
      <div className="cv-pages" data-large={large || undefined} tabIndex={0} role="region" aria-label="Pages of the resume">
        {failed ? (
          <p role="alert">The resume could not be shown here. Write to {email} and I will send it to you.</p>
        ) : !sheets ? (
          <p role="status">Opening the resume</p>
        ) : (
          sheets.map((s, i) => (
            <figure key={i}>
              <div
                aria-hidden="true"
                ref={(el) => {
                  el?.replaceChildren(s.canvas);
                }}
              />
              <figcaption>{s.text}</figcaption>
            </figure>
          ))
        )}
      </div>
    </dialog>
  );
}
