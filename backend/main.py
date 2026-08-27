"""File Vault Manager — API FastAPI para armazenamento de arquivos."""

from __future__ import annotations

import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Annotated
from urllib.parse import quote

from fastapi import FastAPI, File, HTTPException, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles


PROJECT_ROOT = Path(__file__).resolve().parents[1]
# O filesystem do Vercel é somente leitura. Em produção, /tmp evita a falha de
# inicialização, mas é temporário: use Vercel Blob, S3, R2 ou Supabase Storage
# para persistência real de uploads.
default_upload_directory = "/tmp/uploads" if os.getenv("VERCEL") else str(PROJECT_ROOT / "uploads")
UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", default_upload_directory))
FRONTEND_DIST_DIR = PROJECT_ROOT / "dist" / "public"
MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "100"))
MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

app = FastAPI(
    title="File Vault Manager API",
    version="1.0.0",
    description="API para envio, organização, download e exclusão de arquivos.",
)

configured_origins = [
    origin.strip()
    for origin in os.getenv("ALLOWED_ORIGINS", "*").split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=configured_origins or ["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)

# Exposição direta dos arquivos. Em Vercel, os arquivos em /tmp são temporários.
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")


def safe_filename(raw_name: str | None) -> str:
    """Remove caminhos e nomes inválidos sem alterar a extensão do arquivo."""
    filename = Path(raw_name or "arquivo").name.strip()
    if filename in {"", ".", ".."}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="O nome do arquivo é inválido.",
        )
    return filename


def file_metadata(path: Path) -> dict[str, str | int]:
    """Converte atributos do sistema de arquivos para o formato público da API."""
    stat = path.stat()
    return {
        "name": path.name,
        "size": stat.st_size,
        "modified_at": datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat(),
        "extension": path.suffix.lower().lstrip("."),
        "url": f"/files/{quote(path.name)}",
        "direct_url": f"/uploads/{quote(path.name)}",
    }


def create_unique_destination(filename: str) -> tuple[Path, object]:
    """Abre um destino exclusivo com criação atômica para não sobrescrever uploads."""
    source = Path(filename)
    stem = source.stem or "arquivo"
    suffix = source.suffix

    for sequence in range(0, 10_000):
        candidate_name = filename if sequence == 0 else f"{stem} ({sequence}){suffix}"
        candidate = UPLOAD_DIR / candidate_name
        try:
            return candidate, candidate.open("xb")
        except FileExistsError:
            continue

    raise HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail="Não foi possível definir um nome disponível para o arquivo.",
    )


@app.get("/health", tags=["Sistema"])
def health_check() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/upload", status_code=status.HTTP_201_CREATED, tags=["Arquivos"])
async def upload_file(
    file: Annotated[UploadFile, File(description="Arquivo a ser armazenado")],
) -> dict[str, str | int]:
    """Recebe um arquivo multipart e o armazena sem sobrescrever arquivos."""
    filename = safe_filename(file.filename)
    destination: Path | None = None
    stream = None
    total_size = 0

    try:
        destination, stream = create_unique_destination(filename)
        with stream:
            while chunk := await file.read(1024 * 1024):
                total_size += len(chunk)
                if total_size > MAX_UPLOAD_BYTES:
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail=f"O limite por arquivo é de {MAX_UPLOAD_MB} MB.",
                    )
                stream.write(chunk)
    except HTTPException:
        if destination and destination.exists():
            destination.unlink()
        raise
    except OSError as error:
        if destination and destination.exists():
            destination.unlink()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Não foi possível salvar o arquivo no servidor.",
        ) from error
    finally:
        await file.close()

    if destination is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="O upload não criou um destino válido.",
        )
    return file_metadata(destination)


@app.get("/files", tags=["Arquivos"])
def list_files() -> list[dict[str, str | int]]:
    """Lista arquivos armazenados, do mais recentemente alterado para o mais antigo."""
    files = [
        path
        for path in UPLOAD_DIR.iterdir()
        if path.is_file() and not path.name.startswith(".")
    ]
    files.sort(key=lambda item: item.stat().st_mtime, reverse=True)
    return [file_metadata(path) for path in files]


@app.get("/files/{filename}", tags=["Arquivos"])
def download_file(filename: str) -> FileResponse:
    """Entrega um arquivo salvo como download, sem permitir travessia de diretórios."""
    path = UPLOAD_DIR / safe_filename(filename)
    if not path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Arquivo não encontrado.",
        )
    return FileResponse(path=path, filename=path.name, media_type="application/octet-stream")


@app.delete("/files/{filename}", status_code=status.HTTP_204_NO_CONTENT, tags=["Arquivos"])
def delete_file(filename: str) -> None:
    """Remove um arquivo da área de armazenamento."""
    path = UPLOAD_DIR / safe_filename(filename)
    if not path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Arquivo não encontrado.",
        )
    try:
        path.unlink()
    except OSError as error:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Não foi possível excluir o arquivo.",
        ) from error


if FRONTEND_DIST_DIR.exists():
    assets_dir = FRONTEND_DIST_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="frontend-assets")

    @app.get("/{frontend_path:path}", include_in_schema=False)
    def serve_frontend(frontend_path: str) -> FileResponse:
        """Serve o frontend compilado e preserva rotas de cliente quando houver build."""
        candidate = FRONTEND_DIST_DIR / frontend_path
        if frontend_path and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(FRONTEND_DIST_DIR / "index.html")
