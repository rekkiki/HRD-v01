"use client";

import { useEffect, useRef, useState } from "react";

type RichTextEditorProps = {
  value: string;
  onChange: (value: string) => void;
  onImageUpload: (file: File) => Promise<string>;
  disabled?: boolean;
};

type CropRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

type DragMode =
  | "move"
  | "n"
  | "s"
  | "e"
  | "w"
  | "nw"
  | "ne"
  | "sw"
  | "se"
  | null;
type CropHandle = Exclude<DragMode, "move" | null>;

function ToolbarButton({
  label,
  active,
  onClick,
  disabled,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`border px-2.5 py-1 text-xs font-medium transition-colors ${
        active ? "border-black bg-black text-white" : "border-black/30 hover:border-black"
      } disabled:opacity-40 disabled:cursor-not-allowed`}
    >
      {label}
    </button>
  );
}

const MIN_CROP_SIZE = 40;

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

export default function RichTextEditor({
  value,
  onChange,
  onImageUpload,
  disabled = false,
}: RichTextEditorProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const cropCanvasRef = useRef<HTMLCanvasElement>(null);
  const cropImageRef = useRef<HTMLImageElement>(null);

  const [, setSelectionTick] = useState(0);

  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingObjectUrl, setPendingObjectUrl] = useState<string | null>(null);
  const [showFilePrompt, setShowFilePrompt] = useState(false);
  const [showCropEditor, setShowCropEditor] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const [cropRect, setCropRect] = useState<CropRect>({
    x: 40,
    y: 40,
    width: 220,
    height: 220,
  });

  const [dragMode, setDragMode] = useState<DragMode>(null);
  const dragStartRef = useRef<{ x: number; y: number; rect: CropRect } | null>(null);

  useEffect(() => {
    if (!editorRef.current) return;
    if (editorRef.current.innerHTML !== value) {
      editorRef.current.innerHTML = value || "";
    }
  }, [value]);

  const refreshToolbar = () => {
    setSelectionTick((v) => v + 1);
  };

  const inEditorSelection = () => {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return false;

    const container = selection.anchorNode;
    const editor = editorRef.current;

    if (!container || !editor) return false;
    return editor.contains(container);
  };

  useEffect(() => {
    const onSelectionChange = () => {
      if (inEditorSelection()) refreshToolbar();
    };

    document.addEventListener("selectionchange", onSelectionChange);
    return () => document.removeEventListener("selectionchange", onSelectionChange);
  }, []);

  const readCommandState = (command: string) => {
    try {
      return document.queryCommandState(command);
    } catch {
      return false;
    }
  };

  const readFormatBlock = () => {
    try {
      return String(document.queryCommandValue("formatBlock") || "")
        .toLowerCase()
        .replace(/[<>]/g, "");
    } catch {
      return "";
    }
  };

  const block = readFormatBlock();
  const formattingState = {
    h2: block === "h2",
    bold: readCommandState("bold"),
    italic: readCommandState("italic"),
    bullets: readCommandState("insertUnorderedList"),
    numbered: readCommandState("insertOrderedList"),
    quote: block === "blockquote",
    link: readCommandState("createLink"),
  };

  const publishEditorChange = () => {
    onChange(editorRef.current?.innerHTML || "");
    refreshToolbar();
  };

  const runCommand = (command: string, commandValue?: string) => {
    if (disabled) return;
    editorRef.current?.focus();
    document.execCommand(command, false, commandValue);
    publishEditorChange();
  };

  const setFormatBlock = (tag: "p" | "h2" | "blockquote") => {
    if (disabled) return;
    editorRef.current?.focus();
    // Browsers differ: some accept "h2", others require "<h2>".
    document.execCommand("formatBlock", false, tag);
    document.execCommand("formatBlock", false, `<${tag}>`);
    publishEditorChange();
  };

  const toggleHeading = () => {
    if (disabled) return;
    const currentTag = readFormatBlock();
    setFormatBlock(currentTag === "h2" ? "p" : "h2");
  };

  const toggleQuote = () => {
    if (disabled) return;
    const currentTag = readFormatBlock();
    setFormatBlock(currentTag === "blockquote" ? "p" : "blockquote");
  };

  const toggleList = (type: "unordered" | "ordered") => {
    if (disabled) return;
    editorRef.current?.focus();

    const isUnordered = readCommandState("insertUnorderedList");
    const isOrdered = readCommandState("insertOrderedList");

    if (type === "unordered") {
      if (isUnordered) {
        document.execCommand("insertUnorderedList", false);
      } else {
        if (isOrdered) document.execCommand("insertOrderedList", false);
        document.execCommand("insertUnorderedList", false);
      }
    } else {
      if (isOrdered) {
        document.execCommand("insertOrderedList", false);
      } else {
        if (isUnordered) document.execCommand("insertUnorderedList", false);
        document.execCommand("insertOrderedList", false);
      }
    }

    publishEditorChange();
  };

  const handleSetLink = () => {
    if (disabled) return;

    const url = window.prompt("Enter URL", "https://");

    if (url === null) return;

    if (url.trim() === "") {
      runCommand("unlink");
      return;
    }

    runCommand("createLink", url);
  };

  const clearPendingFile = () => {
    if (pendingObjectUrl) URL.revokeObjectURL(pendingObjectUrl);
    setPendingFile(null);
    setPendingObjectUrl(null);
    setShowFilePrompt(false);
    setShowCropEditor(false);
    setCropRect({ x: 40, y: 40, width: 220, height: 220 });
    setDragMode(null);
    dragStartRef.current = null;
  };

  const isPdf = (file: File | null) => {
    if (!file) return false;
    return file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  };

  const isImage = (file: File | null) => {
    if (!file) return false;
    const name = file.name.toLowerCase();
    return file.type.startsWith("image/") || name.endsWith(".png") || name.endsWith(".jpg") || name.endsWith(".jpeg");
  };

  const insertFileIntoEditor = (url: string, file: File) => {
    if (isPdf(file)) {
      const filename = file.name || "PDF";
      runCommand("insertHTML", `<p><a href="${url}" target="_blank" rel="noreferrer">${filename}</a></p>`);
      return;
    }

    runCommand("insertImage", url);
  };

  const uploadAndInsert = async (file: File) => {
    setIsUploading(true);
    try {
      const url = await onImageUpload(file);
      insertFileIntoEditor(url, file);
      clearPendingFile();
    } finally {
      setIsUploading(false);
    }
  };

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) return;

    const name = file.name.toLowerCase();
    const allowed =
      file.type === "application/pdf" ||
      file.type === "image/jpeg" ||
      file.type === "image/png" ||
      name.endsWith(".pdf") ||
      name.endsWith(".jpg") ||
      name.endsWith(".jpeg") ||
      name.endsWith(".png");

    if (!allowed) {
      window.alert("Only PDF, JPEG, and PNG files are allowed.");
      return;
    }

    if (pendingObjectUrl) URL.revokeObjectURL(pendingObjectUrl);

    const objectUrl = URL.createObjectURL(file);
    setPendingFile(file);
    setPendingObjectUrl(objectUrl);
    setShowFilePrompt(true);
  };

  useEffect(() => {
    if (!showCropEditor || !cropImageRef.current) return;

    const img = cropImageRef.current;
    const initializeCrop = () => {
      const displayWidth = img.clientWidth;
      const displayHeight = img.clientHeight;
      const insetX = Math.max(20, Math.round(displayWidth * 0.12));
      const insetY = Math.max(20, Math.round(displayHeight * 0.12));

      setCropRect({
        x: insetX,
        y: insetY,
        width: Math.max(MIN_CROP_SIZE, displayWidth - insetX * 2),
        height: Math.max(MIN_CROP_SIZE, displayHeight - insetY * 2),
      });
    };

    if (img.complete) initializeCrop();
    else img.onload = initializeCrop;
  }, [showCropEditor, pendingObjectUrl]);

  const beginDrag = (
    event: React.MouseEvent,
    mode: DragMode
  ) => {
    if (!cropImageRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    setDragMode(mode);
    dragStartRef.current = {
      x: event.clientX,
      y: event.clientY,
      rect: { ...cropRect },
    };
  };

  useEffect(() => {
    if (!dragMode) return;

    const onMouseMove = (event: MouseEvent) => {
      if (!dragStartRef.current || !cropImageRef.current) return;

      const img = cropImageRef.current;
      const { x: startX, y: startY, rect } = dragStartRef.current;
      const dx = event.clientX - startX;
      const dy = event.clientY - startY;

      const maxWidth = img.clientWidth;
      const maxHeight = img.clientHeight;

      let next: CropRect = { ...rect };

      if (dragMode === "move") {
        next.x = clamp(rect.x + dx, 0, maxWidth - rect.width);
        next.y = clamp(rect.y + dy, 0, maxHeight - rect.height);
      } else {
        const leftActive = dragMode.includes("w");
        const rightActive = dragMode.includes("e");
        const topActive = dragMode.includes("n");
        const bottomActive = dragMode.includes("s");

        let left = rect.x;
        let right = rect.x + rect.width;
        let top = rect.y;
        let bottom = rect.y + rect.height;

        if (leftActive) {
          left = clamp(rect.x + dx, 0, right - MIN_CROP_SIZE);
        }
        if (rightActive) {
          right = clamp(rect.x + rect.width + dx, left + MIN_CROP_SIZE, maxWidth);
        }
        if (topActive) {
          top = clamp(rect.y + dy, 0, bottom - MIN_CROP_SIZE);
        }
        if (bottomActive) {
          bottom = clamp(rect.y + rect.height + dy, top + MIN_CROP_SIZE, maxHeight);
        }

        next = {
          x: left,
          y: top,
          width: right - left,
          height: bottom - top,
        };
      }

      setCropRect(next);
    };

    const onMouseUp = () => {
      setDragMode(null);
      dragStartRef.current = null;
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);

    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [dragMode]);

  const handleConfirmCrop = async () => {
    if (!cropCanvasRef.current || !cropImageRef.current || !pendingFile) return;

    const canvas = cropCanvasRef.current;
    const img = cropImageRef.current;

    const scaleX = img.naturalWidth / img.clientWidth;
    const scaleY = img.naturalHeight / img.clientHeight;

    const sx = Math.round(cropRect.x * scaleX);
    const sy = Math.round(cropRect.y * scaleY);
    const sw = Math.round(cropRect.width * scaleX);
    const sh = Math.round(cropRect.height * scaleY);

    canvas.width = sw;
    canvas.height = sh;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

    const blob = await new Promise<Blob | null>((resolve) => {
      const outputType = pendingFile.type === "image/png" ? "image/png" : "image/jpeg";
      canvas.toBlob(resolve, outputType, 0.92);
    });

    if (!blob) return;

    const ext = pendingFile.type === "image/png" ? "png" : "jpg";
    const croppedFile = new File([blob], `cropped-${Date.now()}.${ext}`, {
      type: blob.type,
    });

    await uploadAndInsert(croppedFile);
  };

  return (
    <>
      <div className="border border-black/20 bg-white">
        <div className="flex flex-wrap items-center gap-1.5 border-b border-black/10 px-3 py-2 bg-black/[0.02]">
          <ToolbarButton
            label="H2"
            onClick={toggleHeading}
            active={formattingState.h2}
            disabled={disabled}
          />
          <ToolbarButton
            label="Bold"
            onClick={() => runCommand("bold")}
            active={formattingState.bold}
            disabled={disabled}
          />
          <ToolbarButton
            label="Italic"
            onClick={() => runCommand("italic")}
            active={formattingState.italic}
            disabled={disabled}
          />
          <ToolbarButton
            label="Bullets"
            onClick={() => toggleList("unordered")}
            active={formattingState.bullets}
            disabled={disabled}
          />
          <ToolbarButton
            label="Numbered"
            onClick={() => toggleList("ordered")}
            active={formattingState.numbered}
            disabled={disabled}
          />
          <ToolbarButton
            label="Quote"
            onClick={toggleQuote}
            active={formattingState.quote}
            disabled={disabled}
          />
          <ToolbarButton
            label="Link"
            onClick={handleSetLink}
            active={formattingState.link}
            disabled={disabled}
          />
          <ToolbarButton
            label="Image/PDF"
            onClick={() => fileInputRef.current?.click()}
            active={false}
            disabled={disabled || isUploading}
          />
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.jpeg,.jpg,.png,application/pdf,image/jpeg,image/png"
          className="hidden"
          onChange={handleFileSelect}
        />

        <div
          ref={editorRef}
          contentEditable={!disabled}
          suppressContentEditableWarning
          onInput={publishEditorChange}
          onKeyUp={refreshToolbar}
          onMouseUp={refreshToolbar}
          onFocus={refreshToolbar}
          className="prose prose-neutral max-w-none min-h-[340px] px-5 py-4 text-[17px] leading-7 focus:outline-none [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-6 [&_ol]:pl-6 [&_li]:my-1"
        />
      </div>

      <canvas ref={cropCanvasRef} className="hidden" />

      {showFilePrompt && pendingFile && (
        <div className="fixed inset-0 z-40 bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md border border-black bg-white p-5 space-y-4">
            <h3 className="text-lg font-semibold">Insert File</h3>
            <p className="text-sm text-black/70">
              {isPdf(pendingFile)
                ? "PDF selected. Crop/edit is available for images only."
                : "Do you want to crop/edit this image before inserting?"}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={clearPendingFile}
                disabled={isUploading}
                className="border border-black px-3 py-2 text-sm hover:bg-black hover:text-white transition-colors"
              >
                Cancel
              </button>

              {isImage(pendingFile) && (
                <button
                  type="button"
                  onClick={() => setShowCropEditor(true)}
                  disabled={isUploading}
                  className="border border-black px-3 py-2 text-sm hover:bg-black hover:text-white transition-colors"
                >
                  Crop / Edit
                </button>
              )}

              <button
                type="button"
                onClick={() => uploadAndInsert(pendingFile)}
                disabled={isUploading}
                className="border border-black bg-black text-white px-3 py-2 text-sm hover:bg-white hover:text-black transition-colors"
              >
                {isUploading ? "Uploading..." : isPdf(pendingFile) ? "Insert PDF" : "Use Original"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showCropEditor && pendingObjectUrl && pendingFile && isImage(pendingFile) && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4 sm:p-6">
          <div className="w-full max-w-3xl border border-black/80 bg-white shadow-xl p-4 sm:p-6 space-y-5">
            <div className="space-y-1.5">
              <h3 className="text-lg font-semibold">Crop / Edit Image</h3>
              <p className="text-xs text-black/60">
                Drag inside the crop area to move it. Drag corners/sides to resize. Confirm when ready.
              </p>
            </div>

            <div className="border border-black/20 bg-black/[0.02] p-3 sm:p-4 select-none">
              <div className="flex justify-center">
                <div className="relative inline-block w-full max-w-[760px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  ref={cropImageRef}
                  src={pendingObjectUrl}
                  alt="Crop preview"
                  className="w-full h-auto max-h-[58vh] object-contain mx-auto block"
                  draggable={false}
                />

                <div
                  className="absolute border-2 border-black bg-transparent cursor-move"
                  style={{
                    left: cropRect.x,
                    top: cropRect.y,
                    width: cropRect.width,
                    height: cropRect.height,
                  }}
                  onMouseDown={(e) => beginDrag(e, "move")}
                >
                  {(["nw", "n", "ne", "e", "se", "s", "sw", "w"] as CropHandle[]).map((handle) => {
                    const styles: Record<string, React.CSSProperties> = {
                      nw: { left: -6, top: -6, cursor: "nwse-resize" },
                      n: { left: "50%", top: -6, marginLeft: -4, cursor: "ns-resize" },
                      ne: { right: -6, top: -6, cursor: "nesw-resize" },
                      e: { right: -6, top: "50%", marginTop: -4, cursor: "ew-resize" },
                      se: { right: -6, bottom: -6, cursor: "nwse-resize" },
                      s: { left: "50%", bottom: -6, marginLeft: -4, cursor: "ns-resize" },
                      sw: { left: -6, bottom: -6, cursor: "nesw-resize" },
                      w: { left: -6, top: "50%", marginTop: -4, cursor: "ew-resize" },
                    };

                    return (
                      <span
                        key={handle}
                        className="absolute w-2 h-2 bg-black"
                        style={styles[handle]}
                        onMouseDown={(e) => beginDrag(e, handle)}
                      />
                    );
                  })}
                </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={clearPendingFile}
                disabled={isUploading}
                className="border border-black px-3 py-2 text-sm hover:bg-black hover:text-white transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => setShowCropEditor(false)}
                disabled={isUploading}
                className="border border-black px-3 py-2 text-sm hover:bg-black hover:text-white transition-colors"
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleConfirmCrop}
                disabled={isUploading}
                className="border border-black bg-black text-white px-3 py-2 text-sm hover:bg-white hover:text-black transition-colors"
              >
                {isUploading ? "Uploading..." : "Confirm Crop"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
