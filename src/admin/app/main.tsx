import { createRoot } from "react-dom/client";
import { Editor } from "./Editor.tsx";

// A file dropped beside the place for it would open in this tab in place of the CMS.
for (const name of ["dragover", "drop"] as const) window.addEventListener(name, (event) => {
  if (event.dataTransfer?.types.includes("Files") && !(event.target as Element).closest?.("input[type=file]")) event.preventDefault();
});

createRoot(document.getElementById("app")!).render(<Editor />);
