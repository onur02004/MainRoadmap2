
import os
import zipfile
from pathlib import Path
from datetime import datetime

# =========================
# CONFIGURATION
# =========================

PROJECT_DIR = Path(__file__).resolve().parent

OUTPUT_DIR = PROJECT_DIR.parent

OUTPUT_NAME = f"{PROJECT_DIR.name}_source_{datetime.now().strftime('%Y%m%d_%H%M%S')}.zip"

MAX_FILE_SIZE_MB = 10

# Directories to exclude
EXCLUDED_DIRS = {
    ".git",
    ".hg",
    ".svn",
    "node_modules",
    "venv",
    ".venv",
    "env",
    "__pycache__",
    ".pytest_cache",
    ".mypy_cache",
    ".ruff_cache",
    ".idea",
    ".vscode",
    "dist",
    "build",
    "coverage",
    ".next",
    ".nuxt",
    "vendor",
    "target",
    "tmp",
    "temp",
    "logs",
    "cache",
    ".cache",
}

# File extensions to include
INCLUDED_EXTENSIONS = {
    ".py", ".js", ".jsx", ".ts", ".tsx",
    ".html", ".htm", ".css", ".scss",
    ".json", ".jsonc",
    ".md", ".txt", ".rst",
    ".yml", ".yaml", ".toml", ".ini",
    ".cfg", ".conf",
    ".sql",
    ".sh", ".bash",
    ".c", ".cpp", ".h", ".hpp",
    ".java", ".cs",
    ".xml", ".svg",
    ".ino",
    ".env.example",
    ".gitignore",
    ".dockerignore",
    ".service",
    ".properties",
}

# Exact filenames to include
INCLUDED_NAMES = {
    "Dockerfile",
    "Makefile",
    "Procfile",
    "LICENSE",
    "README",
    "README.md",
    "requirements.txt",
    "package.json",
    "package-lock.json",
    "pnpm-lock.yaml",
    "yarn.lock",
    "tsconfig.json",
    "vite.config.js",
    "vite.config.ts",
    "eslint.config.js",
    ".gitignore",
    ".dockerignore",
}

# Files / patterns that must NEVER be included
SENSITIVE_NAMES = {
    ".env",
    ".env.local",
    ".env.production",
    ".env.development",
    "id_rsa",
    "id_ed25519",
    "credentials",
    "secrets.json",
    "service-account.json",
}

EXCLUDED_EXTENSIONS = {
    ".jpg", ".jpeg", ".png", ".gif", ".webp",
    ".bmp", ".tiff", ".ico",
    ".mp4", ".mov", ".avi", ".mkv",
    ".mp3", ".wav", ".ogg", ".flac",
    ".pdf",
    ".zip", ".rar", ".7z",
    ".exe", ".dll", ".so",
    ".bin", ".elf",
    ".pyc", ".pyo",
    ".db", ".sqlite", ".sqlite3",
    ".log",
    ".pem", ".key", ".p12", ".pfx",
}

# =========================
# ZIP CREATION
# =========================

def should_include(path: Path):

    name = path.name
    lower_name = name.lower()

    # Sensitive files
    if name in SENSITIVE_NAMES:
        return False

    if lower_name.startswith(".env") and lower_name != ".env.example":
        return False

    if lower_name.endswith((".pem", ".key", ".secret")):
        return False

    # Excluded extensions
    if path.suffix.lower() in EXCLUDED_EXTENSIONS:
        return False

    # Only selected extensions or filenames
    if name not in INCLUDED_NAMES and path.suffix.lower() not in INCLUDED_EXTENSIONS:
        return False

    # Skip large files
    try:
        if path.stat().st_size > MAX_FILE_SIZE_MB * 1024 * 1024:
            return False
    except OSError:
        return False

    return True


def create_zip():

    output_path = OUTPUT_DIR / OUTPUT_NAME

    included = 0
    skipped = 0

    print("\nScanning project...")
    print(f"Project: {PROJECT_DIR}")
    print(f"Output:  {output_path}\n")

    with zipfile.ZipFile(
        output_path,
        "w",
        compression=zipfile.ZIP_DEFLATED,
        compresslevel=6
    ) as archive:

        for root, dirs, files in os.walk(PROJECT_DIR):

            root_path = Path(root)

            # Remove excluded directories from traversal
            dirs[:] = [
                d for d in dirs
                if d not in EXCLUDED_DIRS
                and not d.startswith(".")
            ]

            for filename in files:

                file_path = root_path / filename

                if file_path == Path(__file__).resolve():
                    skipped += 1
                    continue

                if not should_include(file_path):
                    skipped += 1
                    continue

                try:
                    relative_path = file_path.relative_to(PROJECT_DIR)

                    archive.write(
                        file_path,
                        arcname=str(PROJECT_DIR.name / relative_path)
                    )

                    print(f"[+] {relative_path}")
                    included += 1

                except (OSError, PermissionError) as error:
                    print(f"[!] Skipped {file_path}: {error}")
                    skipped += 1

    print("\n========== COMPLETE ==========")
    print(f"Included files: {included}")
    print(f"Skipped files:  {skipped}")
    print(f"ZIP size:       {output_path.stat().st_size / 1024 / 1024:.2f} MB")
    print(f"\nCreated: {output_path}")


if __name__ == "__main__":
    create_zip()
