/**
 * Estilo Arquivo de Oficina: dashboard neo-editorial em papel mineral,
 * grafite e cobre, com hierarquia de fichas, etiquetas e ações operacionais claras.
 */
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useTheme } from "@/contexts/ThemeContext";
import {
  Archive,
  ArrowDownToLine,
  Check,
  ChevronDown,
  Clock3,
  Copy,
  File,
  FileArchive,
  FileCode2,
  FileImage,
  FileText,
  FileVideo,
  FolderOpen,
  HardDrive,
  Loader2,
  Moon,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sun,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { ChangeEvent, DragEvent, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

type SortKey = "modified_at" | "name" | "size";
type UploadStatus = "queued" | "uploading" | "complete" | "error";

interface VaultFile {
  name: string;
  size: number;
  modified_at: string;
  extension: string;
  url: string;
  direct_url?: string;
}

interface ActiveUpload {
  id: string;
  name: string;
  size: number;
  uploadedBytes: number;
  progress: number;
  status: UploadStatus;
  speedBytesPerSecond: number;
  remainingSeconds: number | null;
  errorMessage?: string;
}

interface QueuedUpload {
  id: string;
  file: globalThis.File;
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");
const endpoint = (path: string) => `${API_BASE_URL}${path}`;
const symbolUrl = "/manus-storage/file-vault-symbol_2cc050b8.png";
const uploadAtmosphereUrl = "/manus-storage/file-vault-upload-atmosphere_2590b6f8.jpg";
const archiveObjectUrl = "/manus-storage/file-vault-archive-object_74e69391.jpg";
const catalogueDetailUrl = "/manus-storage/file-vault-catalogue-detail_29679a37.jpg";

const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "gif", "webp", "svg", "avif", "heic"]);
const VIDEO_EXTENSIONS = new Set(["mp4", "mov", "avi", "mkv", "webm"]);
const CODE_EXTENSIONS = new Set(["js", "ts", "tsx", "jsx", "py", "html", "css", "json", "md", "yml", "yaml", "sql", "sh"]);
const ARCHIVE_EXTENSIONS = new Set(["zip", "rar", "7z", "tar", "gz"]);

function directFileUrl(file: VaultFile) {
  return new URL(file.direct_url ?? file.url, API_BASE_URL || window.location.origin).toString();
}

function formatBytes(bytes: number) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** index;
  return `${value >= 10 || index === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[index]}`;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatSpeed(bytesPerSecond: number) {
  return bytesPerSecond > 0 ? `${formatBytes(bytesPerSecond)}/s` : "calculando";
}

function formatDuration(seconds: number | null) {
  if (seconds === null || !Number.isFinite(seconds)) return "calculando";
  if (seconds < 1) return "menos de 1 s";
  if (seconds < 60) return `${Math.ceil(seconds)} s restantes`;
  const minutes = Math.floor(seconds / 60);
  const remaining = Math.ceil(seconds % 60);
  return `${minutes} min ${remaining}s restantes`;
}

function getFileVisual(extension: string) {
  const normalized = extension.toLowerCase();
  if (normalized === "pdf") return { Icon: FileText, label: "PDF", accent: "bg-[#f5e0d6] text-[#9d4128]" };
  if (IMAGE_EXTENSIONS.has(normalized)) return { Icon: FileImage, label: "Imagem", accent: "bg-[#dcece4] text-[#286452]" };
  if (VIDEO_EXTENSIONS.has(normalized)) return { Icon: FileVideo, label: "Vídeo", accent: "bg-[#e9e2f2] text-[#705194]" };
  if (CODE_EXTENSIONS.has(normalized)) return { Icon: FileCode2, label: "Código", accent: "bg-[#e6e9dd] text-[#55653a]" };
  if (ARCHIVE_EXTENSIONS.has(normalized)) return { Icon: FileArchive, label: "Arquivo", accent: "bg-[#f4e9ca] text-[#8a6915]" };
  return { Icon: File, label: normalized ? normalized.toUpperCase() : "ARQ", accent: "bg-[#e8e7e0] text-[#57645d]" };
}

export default function Home() {
  const { theme, toggleTheme } = useTheme();
  const inputRef = useRef<HTMLInputElement>(null);
  const dragCounter = useRef(0);
  const uploadQueueRef = useRef<QueuedUpload[]>([]);
  const isProcessingQueueRef = useRef(false);
  const [files, setFiles] = useState<VaultFile[]>([]);
  const [uploads, setUploads] = useState<ActiveUpload[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("modified_at");
  const [deleteTarget, setDeleteTarget] = useState<VaultFile | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadFiles = async (showRefreshState = false) => {
    if (showRefreshState) setIsRefreshing(true);
    try {
      const response = await fetch(endpoint("/files"));
      if (!response.ok) throw new Error("Não foi possível listar os arquivos.");
      const payload = (await response.json()) as VaultFile[];
      setFiles(payload);
    } catch {
      setFiles([]);
      if (showRefreshState) toast.error("Não foi possível atualizar a coleção.");
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    void loadFiles();
  }, []);

  const visibleFiles = useMemo(() => {
    const normalizedQuery = search.trim().toLocaleLowerCase("pt-BR");
    const filtered = files.filter((file) => file.name.toLocaleLowerCase("pt-BR").includes(normalizedQuery));
    return [...filtered].sort((a, b) => {
      if (sortKey === "name") return a.name.localeCompare(b.name, "pt-BR");
      if (sortKey === "size") return b.size - a.size;
      return new Date(b.modified_at).getTime() - new Date(a.modified_at).getTime();
    });
  }, [files, search, sortKey]);

  const totalBytes = useMemo(() => files.reduce((sum, file) => sum + file.size, 0), [files]);
  const uniqueTypes = useMemo(() => new Set(files.map((file) => file.extension || "sem extensão")).size, [files]);
  const activeUploads = uploads.filter((upload) => upload.status === "uploading");
  const queuedUploads = uploads.filter((upload) => upload.status === "queued");
  const uploadSummary = useMemo(() => {
    const totalTrackedBytes = uploads.reduce((sum, upload) => sum + upload.size, 0);
    const transferredBytes = uploads.reduce((sum, upload) => sum + upload.uploadedBytes, 0);
    return {
      totalTrackedBytes,
      transferredBytes,
      progress: totalTrackedBytes ? Math.min(100, Math.round((transferredBytes / totalTrackedBytes) * 100)) : 0,
    };
  }, [uploads]);

  const updateUpload = (id: string, changes: Partial<ActiveUpload>) => {
    setUploads((current) => current.map((upload) => (upload.id === id ? { ...upload, ...changes } : upload)));
  };

  const uploadOne = (file: globalThis.File, id: string) =>
    new Promise<VaultFile>((resolve, reject) => {
      const request = new XMLHttpRequest();
      const data = new FormData();
      let previousLoaded = 0;
      let previousTime = performance.now();
      let smoothedSpeed = 0;
      data.append("file", file);
      request.open("POST", endpoint("/upload"));
      request.upload.addEventListener("progress", (event) => {
        if (!event.lengthComputable) return;
        const now = performance.now();
        const elapsedSeconds = Math.max((now - previousTime) / 1000, 0.001);
        const instantaneousSpeed = (event.loaded - previousLoaded) / elapsedSeconds;
        smoothedSpeed = smoothedSpeed ? smoothedSpeed * 0.7 + instantaneousSpeed * 0.3 : instantaneousSpeed;
        previousLoaded = event.loaded;
        previousTime = now;
        updateUpload(id, {
          uploadedBytes: event.loaded,
          progress: Math.max(1, Math.round((event.loaded / event.total) * 100)),
          speedBytesPerSecond: smoothedSpeed,
          remainingSeconds: smoothedSpeed > 0 ? (event.total - event.loaded) / smoothedSpeed : null,
        });
      });
      request.addEventListener("load", () => {
        if (request.status >= 200 && request.status < 300) {
          const savedFile = JSON.parse(request.responseText) as VaultFile;
          updateUpload(id, { uploadedBytes: file.size, progress: 100, remainingSeconds: 0, status: "complete" });
          setFiles((current) => [savedFile, ...current.filter((currentFile) => currentFile.name !== savedFile.name)]);
          setIsLoading(false);
          toast.success(`${file.name} foi armazenado.`);
          resolve(savedFile);
          return;
        }
        let message = "Não foi possível enviar este arquivo.";
        try {
          message = JSON.parse(request.responseText).detail ?? message;
        } catch {
          // Mantém uma mensagem operacional caso a resposta não seja JSON.
        }
        updateUpload(id, { status: "error", errorMessage: message, remainingSeconds: null });
        toast.error(message);
        reject(new Error(message));
      });
      request.addEventListener("error", () => {
        const message = "O servidor de arquivos não está acessível.";
        updateUpload(id, { status: "error", errorMessage: message, remainingSeconds: null });
        toast.error(message);
        reject(new Error(message));
      });
      request.send(data);
    });

  const processUploadQueue = async () => {
    if (isProcessingQueueRef.current) return;
    isProcessingQueueRef.current = true;
    let savedAtLeastOneFile = false;

    while (uploadQueueRef.current.length > 0) {
      const nextUpload = uploadQueueRef.current.shift();
      if (!nextUpload) continue;
      updateUpload(nextUpload.id, { status: "uploading" });
      try {
        await uploadOne(nextUpload.file, nextUpload.id);
        savedAtLeastOneFile = true;
      } catch {
        // O estado e a notificação de falha já foram atualizados pelo XMLHttpRequest.
      }
    }

    isProcessingQueueRef.current = false;
    if (savedAtLeastOneFile) await loadFiles();
  };

  const queueFiles = (selectedFiles: globalThis.File[]) => {
    if (!selectedFiles.length) return;
    const queued = selectedFiles.map((file) => ({
      id: `${file.name}-${file.lastModified}-${crypto.randomUUID()}`,
      name: file.name,
      size: file.size,
      uploadedBytes: 0,
      progress: 0,
      status: "queued" as const,
      speedBytesPerSecond: 0,
      remainingSeconds: null,
    }));
    setUploads((current) => [...queued, ...current]);
    uploadQueueRef.current.push(...selectedFiles.map((file, index) => ({ id: queued[index].id, file })));
    void processUploadQueue();
  };

  const handlePicker = (event: ChangeEvent<HTMLInputElement>) => {
    queueFiles(Array.from(event.target.files ?? []));
    event.target.value = "";
  };

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragCounter.current += 1;
    setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragCounter.current -= 1;
    if (dragCounter.current <= 0) {
      dragCounter.current = 0;
      setIsDragging(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragCounter.current = 0;
    setIsDragging(false);
    queueFiles(Array.from(event.dataTransfer.files));
  };

  const copyDirectLink = async (file: VaultFile) => {
    const directLink = directFileUrl(file);
    try {
      await navigator.clipboard.writeText(directLink);
      toast.success("Link direto copiado para a área de transferência.");
    } catch {
      toast.error("Não foi possível copiar o link neste navegador.");
    }
  };

  const downloadFile = (file: VaultFile) => {
    const anchor = document.createElement("a");
    anchor.href = new URL(file.url, API_BASE_URL || window.location.origin).toString();
    anchor.download = file.name;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  const deleteFile = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const response = await fetch(endpoint(`/files/${encodeURIComponent(deleteTarget.name)}`), { method: "DELETE" });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.detail ?? "Não foi possível excluir o arquivo.");
      }
      setFiles((current) => current.filter((file) => file.name !== deleteTarget.name));
      toast.success(`${deleteTarget.name} foi removido.`);
      setDeleteTarget(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível excluir o arquivo.");
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-[248px] flex-col border-r border-[#183c35]/10 bg-[#f1f0e9] px-5 py-6 lg:flex dark:border-white/10 dark:bg-[#132d29]">
        <div className="flex items-center gap-3 px-1">
          <img src={symbolUrl} alt="Símbolo do File Vault" className="h-11 w-11 object-contain" />
          <div>
            <p className="font-display flex items-center gap-1.5 text-[17px] leading-none font-bold tracking-[-0.04em] text-[#183c35] dark:text-[#f7f4ec]"><span>File</span><span className="h-4 w-px bg-[#c7663c]" aria-hidden="true" /><span>Vault</span></p>
            <p className="mt-1 text-[10px] font-bold tracking-[0.19em] text-[#c7663c] uppercase">Arquivo de Oficina</p>
          </div>
        </div>

        <nav aria-label="Navegação principal" className="mt-12 space-y-1">
          <a href="#colecao" className="group flex items-center gap-3 border-l-2 border-[#c7663c] bg-[#183c35] px-3 py-3 text-sm font-bold text-white shadow-[0_10px_24px_rgba(24,60,53,0.14)]">
            <Archive className="size-4 text-[#f4c0a8]" />
            Coleção
          </a>
          <a href="#enviar" className="group flex items-center gap-3 border-l-2 border-transparent px-3 py-3 text-sm font-medium text-[#52635c] transition-colors hover:bg-[#e2e3da] hover:text-[#183c35] dark:text-[#cbd5ce] dark:hover:bg-white/8 dark:hover:text-white">
            <UploadCloud className="size-4" />
            Enviar arquivos
          </a>
          <a href="#atividade" className="group flex items-center gap-3 border-l-2 border-transparent px-3 py-3 text-sm font-medium text-[#52635c] transition-colors hover:bg-[#e2e3da] hover:text-[#183c35] dark:text-[#cbd5ce] dark:hover:bg-white/8 dark:hover:text-white">
            <Clock3 className="size-4" />
            Atividade atual
          </a>
        </nav>

        <div className="archive-status mt-auto overflow-hidden border border-[#183c35]/10 bg-[#e4e1d6] dark:border-white/10 dark:bg-[#183c35]">
          <img src={catalogueDetailUrl} alt="Detalhe de fichas de arquivamento" className="h-28 w-full object-cover mix-blend-multiply dark:mix-blend-normal dark:opacity-70" />
          <div className="p-4">
            <div className="flex items-center gap-2 text-[#183c35] dark:text-[#f7f4ec]"><ShieldCheck className="size-4 text-[#c7663c]" /><span className="text-xs font-bold">Armazenamento local</span></div>
            <p className="mt-2 text-xs leading-relaxed text-[#62736b] dark:text-[#cbd5ce]">Seus arquivos ficam organizados no diretório de armazenamento do servidor.</p>
            <dl className="mt-4 grid grid-cols-3 border-t border-[#183c35]/12 pt-3 dark:border-white/12">
              <div><dt className="text-[9px] font-bold tracking-[0.13em] text-[#718178] uppercase">Itens</dt><dd className="font-display mt-1 text-lg font-bold text-[#183c35] dark:text-white">{files.length.toString().padStart(2, "0")}</dd></div>
              <div><dt className="text-[9px] font-bold tracking-[0.13em] text-[#718178] uppercase">Volume</dt><dd className="font-display mt-1 text-lg font-bold text-[#183c35] dark:text-white">{formatBytes(totalBytes)}</dd></div>
              <div><dt className="text-[9px] font-bold tracking-[0.13em] text-[#718178] uppercase">Tipos</dt><dd className="font-display mt-1 text-lg font-bold text-[#183c35] dark:text-white">{uniqueTypes.toString().padStart(2, "0")}</dd></div>
            </dl>
          </div>
        </div>
      </aside>

      <main className="lg:pl-[248px]">
        <header className="flex min-h-[82px] items-center justify-between border-b border-[#183c35]/10 bg-background/85 px-5 backdrop-blur-md sm:px-8 lg:px-10 dark:border-white/10">
          <div className="flex items-center gap-3 lg:hidden">
            <img src={symbolUrl} alt="Símbolo do File Vault" className="h-10 w-10 object-contain" />
            <span className="font-display flex items-center gap-1.5 text-base font-bold tracking-[-0.04em]"><span>File</span><span className="h-4 w-px bg-[#c7663c]" aria-hidden="true" /><span>Vault</span></span>
          </div>
          <div className="hidden lg:block">
            <p className="section-kicker">Estação de trabalho</p>
            <p className="mt-1 text-sm font-medium text-[#587068] dark:text-[#b9c6be]">Organize, encontre e compartilhe.</p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" onClick={toggleTheme} className="rounded-none border border-[#183c35]/10 text-[#183c35] hover:bg-[#e7e5da] dark:border-white/10 dark:text-[#f7f4ec] dark:hover:bg-white/10" aria-label="Alternar tema">
              {theme === "light" ? <Moon className="size-4" /> : <Sun className="size-4" />}
            </Button>
            <Button onClick={() => inputRef.current?.click()} className="rounded-none bg-[#c7663c] px-4 font-bold text-white shadow-[0_8px_18px_rgba(199,102,60,0.2)] hover:bg-[#aa512d]">
              <Plus className="size-4" />
              <span className="hidden sm:inline">Adicionar arquivos</span>
              <span className="sm:hidden">Adicionar</span>
            </Button>
          </div>
        </header>

        <div className="vault-grid min-h-[calc(100vh-82px)] px-5 py-7 sm:px-8 lg:px-10 lg:py-10">
          <section className="mb-8 flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
            <div className="max-w-2xl">
              <p className="section-kicker">Seu acervo</p>
              <h1 className="font-display mt-3 text-4xl font-bold tracking-[-0.055em] text-[#183c35] sm:text-5xl dark:text-[#f7f4ec]">Arquivos em ordem.<br /><span className="text-[#c7663c]">Trabalho em movimento.</span></h1>
            </div>
            <div className="flex items-center gap-3 border-l-2 border-[#c7663c] bg-[#f4f1e8] px-4 py-3 text-sm text-[#53665e] shadow-[0_8px_24px_rgba(24,60,53,0.05)] dark:bg-[#183c35] dark:text-[#d3ddd6]">
              <HardDrive className="size-4 shrink-0 text-[#c7663c]" />
              <span><strong className="font-bold text-[#183c35] dark:text-white">{formatBytes(totalBytes)}</strong> sob gestão nesta estação</span>
            </div>
          </section>

          <section id="enviar" className="catalog-workbench relative overflow-hidden border border-[#183c35]/15 bg-[#ece9de] shadow-[0_18px_44px_rgba(24,60,53,0.08)] dark:border-white/10 dark:bg-[#183c35]">
            <div className="absolute inset-0 bg-cover bg-center opacity-60 mix-blend-multiply dark:opacity-15 dark:mix-blend-normal" style={{ backgroundImage: `url(${uploadAtmosphereUrl})` }} />
            <div className="absolute inset-0 bg-[#f4f1e8]/72 dark:bg-[#183c35]/85" />
            <div
              role="button"
              tabIndex={0}
              aria-label="Selecionar arquivos para enviar"
              onClick={() => inputRef.current?.click()}
              onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") inputRef.current?.click(); }}
              onDragEnter={handleDragEnter}
              onDragOver={(event) => event.preventDefault()}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`relative m-3 grid min-h-[240px] cursor-pointer place-items-center border border-dashed p-7 text-center transition-all duration-200 sm:m-5 sm:min-h-[260px] ${isDragging ? "border-[#c7663c] bg-[#fffaf4]/85 shadow-[inset_0_0_0_4px_rgba(199,102,60,0.12)] dark:bg-[#143832]/85" : "border-[#183c35]/28 bg-[#f7f4ec]/60 hover:border-[#c7663c] hover:bg-[#fffaf4]/75 dark:border-white/25 dark:bg-[#183c35]/50 dark:hover:bg-[#143832]/70"}`}
            >
              <input ref={inputRef} type="file" multiple className="hidden" onChange={handlePicker} />
              <div className="max-w-xl">
                <div className={`mx-auto grid size-14 place-items-center border transition-colors ${isDragging ? "border-[#c7663c] bg-[#c7663c] text-white" : "border-[#183c35]/15 bg-[#f8f5ed] text-[#c7663c] dark:border-white/10 dark:bg-[#22463f]"}`}><UploadCloud className="size-6" /></div>
                <h2 className="font-display mt-5 text-2xl font-bold tracking-[-0.04em] text-[#183c35] dark:text-[#f7f4ec]">{isDragging ? "Pronto para arquivar" : "Solte os arquivos aqui."}</h2>
                <p className="mt-2 text-sm leading-relaxed text-[#5d7168] dark:text-[#c7d2cb]">Arraste, solte ou selecione itens do seu computador. Cada envio recebe uma ficha própria na coleção.</p>
                <Button type="button" variant="outline" onClick={(event) => { event.stopPropagation(); inputRef.current?.click(); }} className="mt-5 rounded-none border-[#183c35]/25 bg-[#f8f5ed]/80 font-bold text-[#183c35] hover:border-[#c7663c] hover:bg-[#f8f5ed] dark:border-white/20 dark:bg-transparent dark:text-white dark:hover:bg-white/10">
                  <Paperclip className="size-4" />
                  Selecionar arquivos
                </Button>
                <p className="mt-4 text-[10px] font-bold tracking-[0.17em] text-[#78877e] uppercase dark:text-[#a9b5ae]">Limite configurável · 100 MB por arquivo</p>
              </div>
            </div>
          </section>

          {uploads.length > 0 && (
            <section id="atividade" className="mt-5 border-l-2 border-[#c7663c] bg-[#f1eee5] p-4 shadow-[0_8px_22px_rgba(24,60,53,0.05)] dark:bg-[#193630]">
              <div className="mb-3 flex items-center justify-between">
                <div><p className="text-sm font-bold text-[#183c35] dark:text-white">Atividade de envio</p><p className="mt-0.5 text-[10px] font-bold tracking-[0.13em] text-[#77877e] uppercase">{activeUploads.length ? `${activeUploads.length} em andamento` : queuedUploads.length ? `${queuedUploads.length} na fila` : "Histórico recente"}</p></div>
                <button className="text-xs font-bold text-[#64746b] hover:text-[#c7663c] disabled:cursor-not-allowed disabled:opacity-40 dark:text-[#b8c6be]" onClick={() => setUploads((current) => current.filter((upload) => upload.status === "uploading" || upload.status === "queued"))} disabled={uploads.every((upload) => upload.status === "uploading" || upload.status === "queued")}>Limpar concluídos</button>
              </div>
              <div className="mb-4 border border-[#183c35]/10 bg-[#f7f4ec]/70 px-3 py-2.5 dark:border-white/10 dark:bg-[#173630]">
                <div className="flex items-center justify-between gap-3"><span className="text-xs font-bold text-[#355147] dark:text-[#edf2ed]">Progresso total</span><span className="text-xs font-bold text-[#c7663c]">{uploadSummary.progress}%</span></div>
                <div className="mt-2 h-1.5 overflow-hidden bg-[#d7d8cf] dark:bg-white/10"><div className="h-full bg-[#c7663c] transition-[width] duration-200" style={{ width: `${uploadSummary.progress}%` }} /></div>
                <p className="mt-2 text-[10px] font-bold tracking-[0.11em] text-[#718178] uppercase">{formatBytes(uploadSummary.transferredBytes)} de {formatBytes(uploadSummary.totalTrackedBytes)} transferidos · {queuedUploads.length} na fila</p>
              </div>
              <div className="space-y-3">
                {uploads.slice(0, 5).map((upload) => (
                  <div key={upload.id} className="flex items-center gap-3">
                    <div className={`grid size-7 shrink-0 place-items-center ${upload.status === "complete" ? "bg-[#dcece4] text-[#286452]" : upload.status === "error" ? "bg-[#f5e0d6] text-[#9d4128]" : upload.status === "queued" ? "bg-[#e8e7e0] text-[#68796f]" : "bg-[#e7d1c7] text-[#c7663c]"}`}>
                      {upload.status === "uploading" ? <Loader2 className="size-3.5 animate-spin" /> : upload.status === "complete" ? <Check className="size-4" /> : upload.status === "queued" ? <Clock3 className="size-3.5" /> : <X className="size-4" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex justify-between gap-3"><p className="truncate text-xs font-bold text-[#344d45] dark:text-[#edf2ed]">{upload.name}</p><span className="text-[11px] font-bold text-[#687b72] dark:text-[#b8c6be]">{upload.status === "error" ? "falhou" : upload.status === "queued" ? "na fila" : `${upload.progress}%`}</span></div>
                      <div className="mt-1.5 h-1 overflow-hidden bg-[#d7d8cf] dark:bg-white/10"><div className={`h-full transition-[width] duration-200 ${upload.status === "error" ? "bg-[#c7663c]" : upload.status === "queued" ? "bg-[#8d9993]" : "bg-[#183c35] dark:bg-[#efb79f]"}`} style={{ width: `${upload.progress}%` }} /></div>
                      <div className="mt-1.5 flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-[10px] font-medium text-[#718178] dark:text-[#b8c6be]"><span>{formatBytes(upload.uploadedBytes)} de {formatBytes(upload.size)}</span><span>{upload.status === "uploading" ? `${formatSpeed(upload.speedBytesPerSecond)} · ${formatDuration(upload.remainingSeconds)}` : upload.status === "complete" ? "armazenado" : upload.status === "error" ? upload.errorMessage : "aguardando vez"}</span></div>
                    </div>
                  </div>
                ))}
              </div>
              {uploads.length > 5 && <p className="mt-3 text-[10px] font-bold tracking-[0.15em] text-[#718178] uppercase">+ {uploads.length - 5} item{uploads.length - 5 > 1 ? "ns" : ""} no histórico</p>}
            </section>
          )}

          <section className="mt-7 grid gap-4 sm:grid-cols-3">
            <div className="catalog-card border border-[#183c35]/12 bg-[#f7f4ec] p-5 shadow-[0_8px_22px_rgba(24,60,53,0.04)] dark:border-white/10 dark:bg-[#183c35]">
              <p className="section-kicker">Peças catalogadas</p>
              <p className="font-display mt-4 text-4xl font-bold tracking-[-0.05em] text-[#183c35] dark:text-white">{files.length.toString().padStart(2, "0")}</p>
              <p className="mt-1 text-xs text-[#66786f] dark:text-[#bdc9c1]">arquivo{files.length === 1 ? "" : "s"} disponível{files.length === 1 ? "" : "is"}</p>
            </div>
            <div className="catalog-card border border-[#183c35]/12 bg-[#f7f4ec] p-5 shadow-[0_8px_22px_rgba(24,60,53,0.04)] dark:border-white/10 dark:bg-[#183c35]">
              <p className="section-kicker">Espaço ocupado</p>
              <p className="font-display mt-4 text-4xl font-bold tracking-[-0.05em] text-[#183c35] dark:text-white">{formatBytes(totalBytes)}</p>
              <p className="mt-1 text-xs text-[#66786f] dark:text-[#bdc9c1]">volume do acervo atual</p>
            </div>
            <div className="catalog-card relative overflow-hidden border border-[#183c35]/12 bg-[#e7e1d4] p-5 shadow-[0_8px_22px_rgba(24,60,53,0.04)] dark:border-white/10 dark:bg-[#183c35]">
              <img src={archiveObjectUrl} alt="Caixas e pastas do arquivo" className="absolute inset-0 h-full w-full object-cover opacity-25 mix-blend-multiply dark:opacity-20 dark:mix-blend-normal" />
              <div className="relative"><p className="section-kicker">Formatos ativos</p><p className="font-display mt-4 text-4xl font-bold tracking-[-0.05em] text-[#183c35] dark:text-white">{uniqueTypes.toString().padStart(2, "0")}</p><p className="mt-1 text-xs text-[#50635b] dark:text-[#bdc9c1]">tipos na classificação</p></div>
            </div>
          </section>

          <section id="colecao" className="mt-10 pb-8">
            <div className="mb-5 flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
              <div>
                <p className="section-kicker">Coleção de trabalho</p>
                <h2 className="font-display mt-2 text-2xl font-bold tracking-[-0.04em] text-[#183c35] dark:text-white">Localize em segundos</h2>
              </div>
              <div className="flex w-full flex-col gap-2 sm:flex-row xl:w-auto">
                <label className="relative min-w-0 flex-1 xl:w-80"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#68796f]" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por nome..." className="h-10 w-full border border-[#183c35]/15 bg-[#f7f4ec] pl-10 pr-4 text-sm text-[#183c35] outline-none transition-colors placeholder:text-[#839189] focus:border-[#c7663c] focus:ring-2 focus:ring-[#c7663c]/15 dark:border-white/15 dark:bg-[#183c35] dark:text-white dark:placeholder:text-[#aab7b0]" /></label>
                <div className="flex gap-2">
                  <label className="relative flex-1"><span className="sr-only">Ordenar arquivos</span><select value={sortKey} onChange={(event) => setSortKey(event.target.value as SortKey)} className="h-10 w-full appearance-none border border-[#183c35]/15 bg-[#f7f4ec] py-0 pl-3 pr-9 text-sm font-bold text-[#3b5149] outline-none transition-colors focus:border-[#c7663c] dark:border-white/15 dark:bg-[#183c35] dark:text-white"><option value="modified_at">Mais recentes</option><option value="name">Nome A–Z</option><option value="size">Maior tamanho</option></select><ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[#68796f]" /></label>
                  <Button variant="outline" size="sm" onClick={() => void loadFiles(true)} disabled={isRefreshing} className="shrink-0 rounded-none border-[#183c35]/15 bg-[#f7f4ec] font-bold text-[#183c35] hover:border-[#c7663c] hover:bg-[#f7f4ec] dark:border-white/15 dark:bg-[#183c35] dark:text-white dark:hover:bg-[#183c35]"><RefreshCw className={`size-4 ${isRefreshing ? "animate-spin" : ""}`} /><span className="hidden xl:inline">Atualizar</span><span className="sr-only xl:hidden">Atualizar coleção</span></Button>
                </div>
              </div>
            </div>

            <div className="archive-table overflow-hidden border border-[#183c35]/14 bg-[#f7f4ec] shadow-[0_14px_34px_rgba(24,60,53,0.06)] dark:border-white/10 dark:bg-[#173630]">
              <div className="hidden grid-cols-[minmax(0,2.1fr)_120px_160px_218px] gap-4 border-b border-[#183c35]/10 bg-[#e9e7dd] px-5 py-3 text-[10px] font-bold tracking-[0.15em] text-[#60726a] uppercase lg:grid dark:border-white/10 dark:bg-[#1d4039] dark:text-[#b9c7bf]"><span>Arquivo</span><span>Tamanho</span><span>Modificado</span><span className="text-right">Ações</span></div>
              {isLoading ? (
                <div className="grid min-h-60 place-items-center p-8"><div className="flex items-center gap-3 text-sm font-bold text-[#61746b] dark:text-[#b8c6be]"><Loader2 className="size-4 animate-spin text-[#c7663c]" />Lendo a coleção...</div></div>
              ) : visibleFiles.length === 0 ? (
                <div className="grid min-h-72 place-items-center p-8 text-center"><div><div className="mx-auto grid size-12 place-items-center border border-[#183c35]/12 bg-[#eeede5] text-[#c7663c] dark:border-white/10 dark:bg-[#20423b]"><FolderOpen className="size-5" /></div><h3 className="font-display mt-4 text-lg font-bold text-[#183c35] dark:text-white">{files.length && search ? "Nenhum arquivo corresponde à busca" : "A coleção está pronta para começar"}</h3><p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-[#687b72] dark:text-[#bdc9c1]">{files.length && search ? "Tente outro termo de busca ou limpe o campo para visualizar todos os arquivos." : "Envie documentos, imagens, códigos ou arquivos compactados para montar seu acervo."}</p>{!files.length && <Button onClick={() => inputRef.current?.click()} className="mt-5 rounded-none bg-[#183c35] font-bold text-white hover:bg-[#285249] dark:bg-[#c7663c] dark:hover:bg-[#aa512d]"><UploadCloud className="size-4" />Enviar o primeiro arquivo</Button>}</div></div>
              ) : (
                <div>
                  {visibleFiles.map((file) => {
                    const { Icon, label, accent } = getFileVisual(file.extension);
                    return (
                      <article key={file.name} className="file-row grid gap-3 border-b border-[#183c35]/9 px-4 py-4 last:border-b-0 lg:grid-cols-[minmax(0,2.1fr)_120px_160px_218px] lg:items-center lg:gap-4 lg:px-5 dark:border-white/8">
                        <div className="flex min-w-0 items-center gap-3"><div className={`grid size-10 shrink-0 place-items-center ${accent}`}><Icon className="size-5" /></div><div className="min-w-0"><p className="truncate text-sm font-bold text-[#1d4037] dark:text-[#f4f7f4]">{file.name}</p><p className="mt-1 text-[10px] font-bold tracking-[0.13em] text-[#77877e] uppercase"><span className="text-[#c7663c]">{file.extension ? `.${file.extension}` : "sem extensão"}</span><span className="px-1 text-[#a1aaa4]">·</span>{label}</p></div></div>
                        <p className="pl-[52px] text-xs font-medium text-[#60746b] lg:pl-0 dark:text-[#bdc9c1]"><span className="mr-2 text-[10px] font-bold tracking-[0.12em] text-[#a0aba5] uppercase lg:hidden">Tamanho</span>{formatBytes(file.size)}</p>
                        <p className="pl-[52px] text-xs font-medium text-[#60746b] lg:pl-0 dark:text-[#bdc9c1]"><span className="mr-2 text-[10px] font-bold tracking-[0.12em] text-[#a0aba5] uppercase lg:hidden">Alterado</span>{formatDate(file.modified_at)}</p>
                        <div className="flex items-center gap-1 pl-[52px] lg:justify-end lg:pl-0"><Button variant="outline" size="sm" onClick={() => downloadFile(file)} className="rounded-none border-[#183c35]/15 bg-[#f7f4ec] px-2.5 font-bold text-[#28483f] hover:border-[#c7663c] hover:bg-[#f2eee4] dark:border-white/15 dark:bg-transparent dark:text-white dark:hover:bg-white/8" aria-label={`Baixar ${file.name}`}><ArrowDownToLine className="size-4" />Baixar</Button><Button variant="ghost" size="icon-sm" onClick={() => void copyDirectLink(file)} className="rounded-none text-[#456158] hover:bg-[#e5e5db] hover:text-[#183c35] dark:text-[#c6d1ca] dark:hover:bg-white/8 dark:hover:text-white" aria-label={`Copiar link de ${file.name}`}><Copy className="size-4" /></Button><Button variant="ghost" size="icon-sm" onClick={() => setDeleteTarget(file)} className="rounded-none text-[#8a5946] hover:bg-[#f5e0d6] hover:text-[#a0482d] dark:text-[#efb3a2] dark:hover:bg-[#623a30]/40" aria-label={`Excluir ${file.name}`}><Trash2 className="size-4" /></Button></div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>
      </main>

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}>
        <AlertDialogContent className="rounded-none border-[#183c35]/20 bg-[#f7f4ec] dark:border-white/15 dark:bg-[#183c35]">
          <AlertDialogHeader><AlertDialogTitle className="font-display text-xl tracking-[-0.03em]">Remover este arquivo?</AlertDialogTitle><AlertDialogDescription>A exclusão de <strong>{deleteTarget?.name}</strong> remove o item do armazenamento do servidor e não pode ser desfeita.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel className="rounded-none">Manter arquivo</AlertDialogCancel><AlertDialogAction onClick={() => void deleteFile()} disabled={isDeleting} className="rounded-none bg-[#b24f31] text-white hover:bg-[#953f26]">{isDeleting ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}Excluir permanentemente</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
