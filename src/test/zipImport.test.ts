import { describe, it, expect } from "vitest";
import JSZip from "jszip";
import {
  ALL_PHOTO_LOCATION_KEYS,
  ALL_VIDEO_LOCATION_KEYS,
  classifyZipFile,
  generateZipUpdateReport,
  inspectZipArchive,
  primaryPhotoCategory,
  primaryVideoCategory,
  shouldIgnoreZipEntry,
  snapToAspectRatio,
} from "@/lib/zipImport";

describe("zipImport helpers", () => {
  it("ignores directories, macOS metadata, and hidden/system files", () => {
    expect(shouldIgnoreZipEntry("fotos/", true)).toBe(true);
    expect(shouldIgnoreZipEntry("__MACOSX/fotos/._dog.jpg", false)).toBe(true);
    expect(shouldIgnoreZipEntry("fotos/._dog.jpg", false)).toBe(true);
    expect(shouldIgnoreZipEntry(".DS_Store", false)).toBe(true);
    expect(shouldIgnoreZipEntry("pasta/Thumbs.db", false)).toBe(true);
    expect(shouldIgnoreZipEntry("pasta/desktop.ini", false)).toBe(true);
    expect(shouldIgnoreZipEntry("fotos/dog.jpg", false)).toBe(false);
  });

  it("classifies mixed photos, videos, and unsupported files accurately", () => {
    expect(classifyZipFile("dia1/Dog01.JPG")).toEqual({
      kind: "photo",
      ext: "jpg",
      mime: "image/jpeg",
      fileName: "Dog01.JPG",
    });
    expect(classifyZipFile("foto.webp").kind).toBe("photo");
    expect(classifyZipFile("videos/Banho.MP4")).toEqual({
      kind: "video",
      ext: "mp4",
      mime: "video/mp4",
      fileName: "Banho.MP4",
    });
    expect(classifyZipFile("clip.mov").kind).toBe("video");
    expect(classifyZipFile("leiame.txt").kind).toBe("ignored");
    expect(classifyZipFile("sem-extensao").kind).toBe("ignored");
  });

  it("snaps video dimensions to the closest supported aspect ratio", () => {
    expect(snapToAspectRatio(1920, 1080)).toBe("16:9");
    expect(snapToAspectRatio(1600, 1200)).toBe("4:3");
    expect(snapToAspectRatio(1080, 1080)).toBe("1:1");
    expect(snapToAspectRatio(900, 1200)).toBe("3:4");
    expect(snapToAspectRatio(1080, 1920)).toBe("9:16");
    expect(snapToAspectRatio(0, 0)).toBe("16:9");
  });

  it("includes all photo and video locations and computes primary categories", () => {
    expect(ALL_PHOTO_LOCATION_KEYS).toEqual([
      "galeria",
      "home",
      "hotelzinho",
      "conhecer",
      "transporte",
      "destaques_home",
      "destaques_hotel",
    ]);
    expect(ALL_VIDEO_LOCATION_KEYS).toEqual([
      "geral",
      "home",
      "hotelzinho",
      "conhecer",
      "transporte",
    ]);
    expect(primaryPhotoCategory(["home", "hotelzinho"])).toBe("hotelzinho");
    expect(primaryPhotoCategory(["home"])).toBe("galeria");
    expect(primaryVideoCategory(["home", "transporte"])).toBe("transporte");
    expect(primaryVideoCategory(["home"])).toBe("geral");
  });

  it("inspects a mixed ZIP archive and separates photos, videos, and ignored files", async () => {
    const zip = new JSZip();
    zip.file("fotos/banho.jpg", "fake-jpg-bytes");
    zip.file("tosa.png", "fake-png-bytes");
    zip.file("videos/brincando.mp4", "fake-mp4-bytes");
    zip.file("hotel.webm", "fake-webm-bytes");
    zip.file("__MACOSX/fotos/._banho.jpg", "appledouble");
    zip.file("notas.txt", "ignored");

    const buffer = await zip.generateAsync({ type: "uint8array" });
    const inspected = await inspectZipArchive(buffer);

    expect(inspected.photos.map((p) => p.fileName)).toEqual(["banho.jpg", "tosa.png"]);
    expect(inspected.videos.map((v) => v.fileName)).toEqual(["hotel.webm", "brincando.mp4"]);
    expect(inspected.ignored).toEqual(["__MACOSX/fotos/._banho.jpg", "notas.txt"]);
  });

  it("generates a formatted update report reflecting uploaded counts and target sections", () => {
    const report = generateZipUpdateReport({
      photosUploaded: 77,
      videosUploaded: 4,
      photoLocations: ["galeria", "destaques_home"],
      videoLocations: ["geral"],
      zipFileName: "lote-semana.zip",
    });

    expect(report).toContain("RELATÓRIO SEMANAL DE ATUALIZAÇÃO");
    expect(report).toContain("**77 novas fotos** à **Galeria Geral**");
    expect(report).toContain("**Destaque da Semana**");
    expect(report).toContain("**4 novos vídeos**");
    expect(report).toContain("não foram recebidas novas fotos ou vídeos** para atualização da página Hotelzinho");
    expect(report).toContain("não foram recebidas novas fotos ou vídeos** para atualização da página Transporte");
    expect(report).toContain("M Vortex Studio");
    expect(report).toContain("levillepet.com.br");
  });
});
