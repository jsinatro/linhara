import { auditProject } from "./audit.ts";
import type { Project } from "./model.ts";

self.addEventListener("message", (event: MessageEvent<Project>) => {
  self.postMessage(auditProject(event.data));
});
