import { createRoot } from "react-dom/client";
import { keepPage } from "../media/drop.ts";
import { Editor } from "./Editor.tsx";


keepPage(window);
createRoot(document.getElementById("app")!).render(<Editor />);
