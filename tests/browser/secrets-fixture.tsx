import { createRoot } from "react-dom/client";
import { Secrets } from "../../src/credentials/react.js";
createRoot(document.querySelector("main")!).render(<Secrets workspaceLabel="Sample HQ" endpoint="/api"/>);
