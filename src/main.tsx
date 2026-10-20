import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MotionRoot } from "@kit/lib/motion";
import "./design/theme.css";
import { App } from "./app/app";
import { DirectoryProvider } from "./db/directory";
import { MineProvider } from "./db/mine";

/* Start the map library downloading now, in parallel with the app, rather
   than after the first render mounts the map. Same chunk the map imports, so
   it is fetched once. */
if (import.meta.env.VITE_MAPBOX_TOKEN) {
  void import("mapbox-gl");
  void import("mapbox-gl/dist/mapbox-gl.css");
}

/* No auth provider. The Neon SDK holds the session itself — including an
   anonymous token for readers with no account — so `useViewer` reads it
   directly and there is no context to wrap the tree in. */
const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("index.html has no #root element");
createRoot(rootEl).render(
  <StrictMode>
    {/* Every motion/react animation below honours prefers-reduced-motion. */}
    <MotionRoot>
      <DirectoryProvider>
        <MineProvider>
          <App />
        </MineProvider>
      </DirectoryProvider>
    </MotionRoot>
  </StrictMode>,
);
