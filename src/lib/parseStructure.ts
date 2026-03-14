import JSZip from "jszip";

export interface ScanItem {
  file: File | { name: string; arrayBuffer: () => Promise<ArrayBuffer> };
  filePath: string;       // path lengkap di struktur
  fileName: string;       // nama file saja
  tanggalFolder: string;  // tanggal dari nama folder (raw)
  daerah: string;         // nama daerah dari folder
  nominalFolder: number;  // nominal dari nama folder (angka)
  previewUrl?: string;    // untuk preview di UI
}

// Parse tanggal dari nama folder — support berbagai format
function parseFolderDate(folderName: string): string {
  // Normalisasi pemisah jadi -
  const normalized = folderName.replace(/[_\.\/\\]/g, "-");

  // Coba berbagai pola
  const patterns = [
    // YYYY-MM-DD
    /^(\d{4})-(\d{1,2})-(\d{1,2})$/,
    // DD-MM-YYYY
    /^(\d{1,2})-(\d{1,2})-(\d{4})$/,
  ];

  for (const pattern of patterns) {
    const match = normalized.match(pattern);
    if (match) {
      if (match[1].length === 4) {
        // YYYY-MM-DD
        return `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`;
      } else {
        // DD-MM-YYYY → normalize ke YYYY-MM-DD
        return `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`;
      }
    }
  }

  // Jika tidak cocok format standar, kembalikan apa adanya
  return folderName;
}

// Ekstrak daerah dan nominal dari nama folder (e.g. "Surabaya_500000" atau "Jakarta 1500000")
function parseDaerahNominal(folderName: string): { daerah: string; nominal: number } {
  // Ambil semua angka dari nama folder
  const numbers = folderName.match(/\d[\d.,]*/g);
  let nominal = 0;

  if (numbers && numbers.length > 0) {
    // Ambil angka terpanjang/terbesar (kemungkinan nominal)
    const bestNumber = numbers.reduce((a, b) => (a.length >= b.length ? a : b));
    nominal = parseInt(bestNumber.replace(/[.,]/g, ""), 10) || 0;
  }

  // Daerah: hapus angka dan pemisah dari nama folder
  const daerah = folderName
    .replace(/[\d.,]+/g, "")
    .replace(/[_\-]+/g, " ")
    .trim();

  return { daerah, nominal };
}

const IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".gif", ".bmp", ".webp", ".heic", ".heif"];

function isImage(filename: string): boolean {
  const ext = filename.toLowerCase().substring(filename.lastIndexOf("."));
  return IMAGE_EXTENSIONS.includes(ext);
}

// Parse dari FileList (webkitdirectory input)
export async function parseFromFileList(files: FileList): Promise<ScanItem[]> {
  const items: ScanItem[] = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const relativePath = (file as File & { webkitRelativePath: string }).webkitRelativePath || file.name;

    if (!isImage(file.name)) continue;

    // Pecah path: mainFolder / tanggal / daerahNominal / file
    const parts = relativePath.split("/").filter(Boolean);
    if (parts.length < 4) continue;

    const tanggalRaw = parts[parts.length - 3];
    const daerahNominalRaw = parts[parts.length - 2];

    const tanggalFolder = parseFolderDate(tanggalRaw);
    const { daerah, nominal } = parseDaerahNominal(daerahNominalRaw);

    const previewUrl = URL.createObjectURL(file);

    items.push({
      file,
      filePath: relativePath,
      fileName: file.name,
      tanggalFolder,
      daerah,
      nominalFolder: nominal,
      previewUrl,
    });
  }

  return items;
}

// Parse dari file ZIP
export async function parseFromZip(zipFile: File): Promise<ScanItem[]> {
  const items: ScanItem[] = [];
  const zip = await JSZip.loadAsync(zipFile);

  for (const [relativePath, zipEntry] of Object.entries(zip.files)) {
    if (zipEntry.dir) continue;
    const filename = relativePath.split("/").filter(Boolean).pop() || "";
    if (!isImage(filename)) continue;

    const parts = relativePath.split("/").filter(Boolean);
    if (parts.length < 4) continue;

    const tanggalRaw = parts[parts.length - 3];
    const daerahNominalRaw = parts[parts.length - 2];

    const tanggalFolder = parseFolderDate(tanggalRaw);
    const { daerah, nominal } = parseDaerahNominal(daerahNominalRaw);

    // Lazy load: wrap zipEntry
    const fileProxy = {
      name: filename,
      arrayBuffer: () => zipEntry.async("arraybuffer"),
    };

    items.push({
      file: fileProxy,
      filePath: relativePath,
      fileName: filename,
      tanggalFolder,
      daerah,
      nominalFolder: nominal,
    });
  }

  return items;
}
