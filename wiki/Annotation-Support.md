# W3C and IIIF support

## Reading

The editor fetches the AnnotationPages a manifest and its canvases reference (or
embed) and shows them read-only:

- on images, shapes Annotorious can parse — `xywh` fragments and SVG selectors —
  are drawn in grey;
- on recordings, supplementing annotations with a time range form the transcript,
  and the rest are listed with Jump;
- all of them appear in the annotation list.

Further pages can be loaded beside the manifest's with `annotations.sources`
(a list of AnnotationPage URLs), for example a host's private page that adds the
user's annotations still waiting for a moderator. Annotations are merged by id,
and the copy from `sources` is used.

### Moderation state

A host can mark the annotations it serves with schema.org's
`creativeWorkStatus` (the full IRIs `http://schema.org/creativeWorkStatus` and
`https://schema.org/creativeWorkStatus` are read too):

| Value        | Shown                                                                                 |
| ------------ | ------------------------------------------------------------------------------------- |
| `"Draft"`    | an "Awaiting moderation" tag on the card, and a purple outline on the image           |
| `"Rejected"` | a "Rejected" tag; the annotation is read-only (no Edit or Delete, whatever `permissions` say) |
| none         | published: shown as usual                                                             |

The editor's own word "draft" means something else: a new annotation not yet
saved (a `urn:uuid:` id). Once the user changes an annotation, its card shows
the editor's own state, not the host's; the next load shows what the host
decided. The status is never sent back in `created`, `updated` or a download.

Caption files (`text/vtt` bodies) are left to RAMP. The manifest is never changed:
a table of contents is handed to the host to add to it ([Tables of contents](Tables-of-Contents)).

## Writing

Each annotation has one motivation, set by what the user chose to do:
`commenting`, `supplementing`, `tagging`, `identifying`, `highlighting` or
`linking`. Text is a `TextualBody` with `language` set; the same text in
several languages is a `Choice` of them (IIIF Cookbook recipe 0346). A note's
title is the annotation's IIIF `label` language map. Each keyword is its own
tagging annotation (recipe 0021). Only identifying bodies carry a `purpose`.
Suggestions from AI keep the model as the body's `generator`.
[Storing annotations in a host](Host-Storage-Lessons) maps each intent to its
cookbook recipes.

Targets are canvas coordinates, scaled from the image when the painted image and
the canvas differ in size. A host annotation added with `addAnnotation` is read
back the same way: a time range, a shape, a canvas or the manifest.

New annotations carry `urn:uuid:` identifiers until the host assigns HTTP(S)
ones. The export reports which are still unresolved, and `publicationValid`
stays false until there are none.

## What Mango does not do

Mango does not provide an annotation server. The host application must
authenticate, authorise, convert where necessary, and persist what the editor
exports.

Motivations other than the six above are read as the nearest intent when edited
(`describing` as a note, `transcribing` as a transcription, …) and are written
back with the intent's motivation. Test multiple bodies, custom purposes,
selectors and extension properties before using the editor on them.
