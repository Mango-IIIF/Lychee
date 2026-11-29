<svelte:options
  customElement={{
    tag: 'mango-annotation-editor',
    shadow: 'open',
    props: {
      manifestId: { attribute: 'manifest-id', type: 'String', reflect: true },
      config: { attribute: 'config', type: 'String', reflect: false },
      plugins: { attribute: 'plugins', type: 'Object', reflect: false },
    },
  }}
/>

<script lang="ts">
  import type {
    ContentSize,
    MediaType,
    ViewBox,
    ViewerCoreInstance,
    ViewerEventMap,
    ViewerPlugin,
    ViewerStateSnapshot,
  } from '@mango-iiif/iiif-viewer/core';
  import type { AnnotationChangeset, ExportData, ExportKind } from '../annotations/export';
  import type { Range } from '../annotations/structures';
  import type { Annotation } from '@mango-iiif/annotation';
  import type { AnnotateConfig } from '../core/types/config';
  import AnnotationEditor from '../host/AnnotationEditor.svelte';

  export let manifestId = '';
  export let config: string | AnnotateConfig | undefined = undefined;
  export let plugins: ViewerPlugin[] = [];

  let editor: AnnotationEditor | null = null;

  /** The embedded viewer's API, for pan, zoom and canvas control. */
  export function getViewer(): ViewerCoreInstance | null {
    return editor?.getViewer() ?? null;
  }

  /*
   * The embedded viewer's navigation, on the element itself, so a host page
   * can pan, zoom and turn pages exactly as it would with `<mango-viewer>`.
   */
  const viewerApi = () => getViewer();

  export function getViewBox(): ViewBox | null {
    return viewerApi()?.getViewBox() ?? null;
  }

  export function setViewBox(box: ViewBox): void {
    viewerApi()?.setViewBox(box);
  }

  export function getContentSize(): ContentSize | null {
    return viewerApi()?.getContentSize?.() ?? null;
  }

  export function getZoom(): number {
    return viewerApi()?.getZoom() ?? 100;
  }

  export function setZoom(percent: number): void {
    viewerApi()?.setZoom(percent);
  }

  export function zoomIn(): void {
    viewerApi()?.zoomIn();
  }

  export function zoomOut(): void {
    viewerApi()?.zoomOut();
  }

  export function goHome(): void {
    viewerApi()?.goHome();
  }

  export function panTo(x: number, y: number): void {
    viewerApi()?.panTo(x, y);
  }

  export function getState(): ViewerStateSnapshot | null {
    return viewerApi()?.getState() ?? null;
  }

  export function getManifestId(): string | null {
    return viewerApi()?.getManifestId() ?? null;
  }

  export function setManifest(id: string): void {
    viewerApi()?.setManifest(id);
  }

  export function getMediaType(): MediaType | null {
    return viewerApi()?.getMediaType() ?? null;
  }

  export function getCanvasIndex(): number {
    return viewerApi()?.getCanvasIndex() ?? -1;
  }

  export function getCanvasId(): string | null {
    return viewerApi()?.getCanvasId() ?? null;
  }

  export function getCanvasCount(): number {
    return viewerApi()?.getCanvasCount() ?? 0;
  }

  export function setCanvasByIndex(index: number): void {
    viewerApi()?.setCanvasByIndex(index);
  }

  export function setCanvasById(canvasId: string): void {
    viewerApi()?.setCanvasById(canvasId);
  }

  /** The current canvas's annotations, as W3C: the manifest's and the user's own. */
  export function getAnnotations(): Annotation[] {
    return editor?.getAnnotations() ?? [];
  }

  /** Every annotation the user has made, across all canvases, as W3C. */
  export function getUserAnnotations(): Annotation[] {
    return editor?.getUserAnnotations() ?? [];
  }

  /** The table of contents being written, as IIIF Ranges for the manifest's `structures`. */
  export function getStructures(): Range[] {
    return editor?.getStructures() ?? [];
  }

  /** Opens a table of contents (IIIF Ranges) as the saved one, e.g. what the host stored. */
  export function setStructures(structures: unknown[]): void {
    editor?.setStructures(structures);
  }

  /** Sends the host `exportAnnotationPage` and/or `exportStructures`, as the download does, without the file. */
  export function exportToHost(include?: ExportKind[]): ExportData {
    return editor?.exportToHost(include) ?? {};
  }

  /** Pending session changes (`created`, `updated`, `deleted`, plus `structures` if modified). */
  export function getChangeset(): AnnotationChangeset {
    return (
      editor?.getChangeset() ?? {
        manifestId: manifestId ?? '',
        created: [],
        updated: [],
        deleted: [],
        structuresChanged: false,
        hasChanges: false,
      }
    );
  }

  /** Restores a previously exported changeset (e.g. after a rejected form submit). */
  export function setChangeset(changeset: Partial<AnnotationChangeset>): void {
    editor?.setChangeset(changeset);
  }

  /** True when the sidebar form or table of contents has edits not yet applied/saved. */
  export function hasUnsavedDraft(): boolean {
    return editor?.hasUnsavedDraft() ?? false;
  }

  /** Adds a W3C annotation to the user's own, e.g. one loaded from the host's store. */
  export function addAnnotation(annotation: Annotation): void {
    editor?.addAnnotation(annotation);
  }

  /** Replaces the user's annotations. */
  export function setAnnotations(annotations: Annotation[]): void {
    editor?.setAnnotations(annotations);
  }

  export function removeAnnotation(annotationId: string): void {
    editor?.removeAnnotation(annotationId);
  }

  /* Viewer events (navigation, zoom). Images only: audio and video have no embedded viewer. */
  export function on<K extends keyof ViewerEventMap>(
    event: K,
    handler: (payload: ViewerEventMap[K]) => void,
  ): () => void {
    return viewerApi()?.on(event, handler) ?? (() => undefined);
  }

  export function off<K extends keyof ViewerEventMap>(
    event: K,
    handler: (payload: ViewerEventMap[K]) => void,
  ): void {
    viewerApi()?.off(event, handler);
  }
</script>

<div class="element-root">
  <AnnotationEditor bind:this={editor} bind:manifestId {config} {plugins} />
</div>

<style>
  :host {
    display: block;
    width: 100%;
    /*
     * The element owns one definite block size. Embedders can override this
     * with ordinary site CSS (`mango-annotation-editor { height: 900px; }`) or
     * with the custom property. A definite host height keeps the shadow layout
     * from alternating between percentage and intrinsic sizing at breakpoints.
     */
    height: var(--mango-viewer-height, min(720px, 100vh));
    height: var(--mango-viewer-height, min(720px, 100svh));
    min-height: 0;
  }

  .element-root {
    width: 100%;
    height: 100%;
    min-height: 0;
    box-sizing: border-box;
  }
</style>
