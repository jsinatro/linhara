import { assertValidProject, type Project } from "./model.ts";

const DATABASE_NAME = "linhara-local";
const DATABASE_VERSION = 1;
const PROJECTS_STORE = "projects";
const ACTIVE_KEY = "active-project";

interface StoredProject {
  key: string;
  project: Project;
}

function openDatabase(): Promise<IDBDatabase> {
  if (!globalThis.indexedDB) {
    return Promise.reject(new Error("Este navegador não oferece IndexedDB."));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(PROJECTS_STORE)) {
        database.createObjectStore(PROJECTS_STORE, { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Não foi possível abrir o armazenamento local."));
    request.onblocked = () => reject(new Error("Feche outras abas do Linhara para atualizar o armazenamento."));
  });
}

export async function loadProject(): Promise<Project | undefined> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction(PROJECTS_STORE, "readonly")
      .objectStore(PROJECTS_STORE)
      .get(ACTIVE_KEY) as IDBRequest<StoredProject | undefined>;
    request.onsuccess = () => {
      try {
        if (request.result === undefined) {
          resolve(undefined);
          return;
        }
        assertValidProject(request.result.project);
        resolve(request.result.project);
      } catch (error) {
        reject(error);
      } finally {
        database.close();
      }
    };
    request.onerror = () => {
      database.close();
      reject(request.error ?? new Error("Não foi possível ler o projeto local."));
    };
  });
}

export async function saveProject(project: Project): Promise<void> {
  assertValidProject(project);
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(PROJECTS_STORE, "readwrite");
    transaction.objectStore(PROJECTS_STORE).put({ key: ACTIVE_KEY, project } satisfies StoredProject);
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error ?? new Error("Não foi possível salvar o projeto."));
    };
    transaction.onabort = () => {
      database.close();
      reject(transaction.error ?? new Error("O salvamento local foi cancelado."));
    };
  });
}
