"use client";

/**
 * Composable drag-and-drop FileUpload primitives inspired by
 * `prompt-kit.com/docs/file-upload`.
 *
 * Scoped cleanly inside the TimeBot container (using a drag-enter/leave depth
 * counter so child element boundaries never flicker) and exposes both a
 * full-surface dropzone overlay and a declarative trigger button.
 */

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { UploadCloud } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ATTACHMENT_ACCEPT_ATTR } from "@/lib/ai/attachments";
import { cn } from "@/lib/utils";

interface FileUploadContextValue {
  isDragging: boolean;
  disabled: boolean;
  multiple: boolean;
  openPicker: () => void;
}

const FileUploadContext = createContext<FileUploadContextValue | null>(null);

function useFileUploadContext(): FileUploadContextValue {
  const ctx = useContext(FileUploadContext);
  if (!ctx) {
    throw new Error(
      "FileUpload subcomponents must be rendered inside <FileUpload>.",
    );
  }
  return ctx;
}

export interface FileUploadProps {
  onFilesAdded: (files: File[]) => void;
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
}

function hasFilePayload(event: DragEvent): boolean {
  const types = event.dataTransfer?.types;
  if (!types) return false;
  return Array.from(types).includes("Files");
}

export function FileUpload({
  onFilesAdded,
  accept = ATTACHMENT_ACCEPT_ATTR,
  multiple = true,
  disabled = false,
  className,
  children,
}: FileUploadProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const [isDragging, setIsDragging] = useState(false);

  const openPicker = useCallback(() => {
    if (disabled) return;
    inputRef.current?.click();
  }, [disabled]);

  useEffect(() => {
    const element = containerRef.current;
    if (!element || disabled) {
      setIsDragging(false);
      dragDepthRef.current = 0;
      return;
    }

    function handleDragEnter(event: DragEvent): void {
      if (!hasFilePayload(event)) return;
      event.preventDefault();
      dragDepthRef.current += 1;
      setIsDragging(true);
    }

    function handleDragOver(event: DragEvent): void {
      if (!hasFilePayload(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    }

    function handleDragLeave(event: DragEvent): void {
      if (!hasFilePayload(event)) return;
      event.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) {
        setIsDragging(false);
      }
    }

    function handleDrop(event: DragEvent): void {
      if (!hasFilePayload(event)) return;
      event.preventDefault();
      dragDepthRef.current = 0;
      setIsDragging(false);

      const files = Array.from(event.dataTransfer?.files ?? []);
      if (files.length === 0) return;
      onFilesAdded(multiple ? files : files.slice(0, 1));
    }

    element.addEventListener("dragenter", handleDragEnter);
    element.addEventListener("dragover", handleDragOver);
    element.addEventListener("dragleave", handleDragLeave);
    element.addEventListener("drop", handleDrop);

    return () => {
      element.removeEventListener("dragenter", handleDragEnter);
      element.removeEventListener("dragover", handleDragOver);
      element.removeEventListener("dragleave", handleDragLeave);
      element.removeEventListener("drop", handleDrop);
    };
  }, [disabled, multiple, onFilesAdded]);

  const handleInputChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.target.files ?? []);
      if (files.length > 0) {
        onFilesAdded(multiple ? files : files.slice(0, 1));
      }
      // Reset so picking the same file again still fires onChange.
      event.target.value = "";
    },
    [multiple, onFilesAdded],
  );

  const contextValue = useMemo<FileUploadContextValue>(
    () => ({ isDragging, disabled, multiple, openPicker }),
    [isDragging, disabled, multiple, openPicker],
  );

  return (
    <FileUploadContext.Provider value={contextValue}>
      <div
        ref={containerRef}
        className={cn("relative flex min-h-0 flex-1 flex-col", className)}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          onChange={handleInputChange}
          aria-hidden="true"
          tabIndex={-1}
          className="sr-only"
        />
        {children}
      </div>
    </FileUploadContext.Provider>
  );
}

export interface FileUploadTriggerProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> {
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
}

export function FileUploadTrigger({
  onClick,
  disabled: propDisabled,
  type = "button",
  children,
  ...props
}: FileUploadTriggerProps) {
  const { openPicker, disabled } = useFileUploadContext();
  const isDisabled = disabled || propDisabled;

  function handleClick(event: React.MouseEvent<HTMLButtonElement>): void {
    onClick?.(event);
    if (!event.defaultPrevented && !isDisabled) {
      openPicker();
    }
  }

  return (
    <button type={type} disabled={isDisabled} onClick={handleClick} {...props}>
      {children}
    </button>
  );
}

export interface FileUploadContentProps {
  className?: string;
}

const SUPPORTED_BADGES = [
  "PNG · JPG · WebP",
  "Excel · CSV",
  "Agenda .ICS",
  "TXT · MD · JSON",
] as const;

/**
 * Full-panel drag-over overlay shown while files are dragged over TimeBot.
 */
export function FileUploadContent({ className }: FileUploadContentProps) {
  const { isDragging } = useFileUploadContext();
  const prefersReducedMotion = useReducedMotion();

  return (
    <AnimatePresence>
      {isDragging && (
        <motion.div
          key="file-upload-dropzone"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.16 }}
          className={cn(
            "pointer-events-none absolute inset-2 z-40 flex items-center justify-center rounded-2xl border-2 border-orange-500 border-dashed bg-card/92 p-6 backdrop-blur-sm dark:bg-neutral-950/92",
            className,
          )}
          aria-live="polite"
        >
          <motion.div
            initial={
              prefersReducedMotion
                ? undefined
                : { opacity: 0, scale: 0.96, y: 6 }
            }
            animate={
              prefersReducedMotion ? undefined : { opacity: 1, scale: 1, y: 0 }
            }
            exit={
              prefersReducedMotion
                ? undefined
                : { opacity: 0, scale: 0.96, y: 4 }
            }
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="flex max-w-xs flex-col items-center text-center"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-500/15 text-orange-600 ring-1 ring-orange-500/30 dark:text-orange-400">
              <UploadCloud className="h-6 w-6" aria-hidden="true" />
            </span>

            <p className="mt-3 font-semibold font-sora text-foreground text-sm tracking-tight">
              Solte aqui para analisar com o TimeBot
            </p>
            <p className="mt-1 text-neutral-600 text-xs leading-relaxed dark:text-neutral-300">
              Capturas de agenda ou Teams, planilhas de horas e anotações entram
              direto no contexto da conversa.
            </p>

            <div className="mt-3.5 flex flex-wrap justify-center gap-1.5">
              {SUPPORTED_BADGES.map((badge) => (
                <span
                  key={badge}
                  className="rounded-full border border-border/70 bg-neutral-100/90 px-2 py-0.5 font-mono text-[10px] text-neutral-700 dark:border-white/10 dark:bg-neutral-900 dark:text-neutral-300"
                >
                  {badge}
                </span>
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
