# Tattoo editing and stencil workflows

Research snapshot, January 1, 2027. The scope is 25 mobile and web products for composition, placement, stencil conversion or printing. We read public App Store and Google Play reviews and developer responses for eight products, then checked 17 additional product descriptions and two artist discussions. Storefronts included English and Spanish listings. This is a qualitative sample. Ratings, review frequency, market share and current pricing cannot be inferred from these examples. We did not run the competitors or compare physical printer output.

## What artists reported

| Product and evidence | Friction or benefit | Inkform decision |
| --- | --- | --- |
| [Ghostline US reviews](https://apps.apple.com/us/app/ghostline/id6444372551?see-all=reviews) and [UK reviews](https://apps.apple.com/gb/app/ghostline/id6444372551?platform=iphone&see-all=reviews) | Artists value a single workflow for large pieces. A reviewer wanted sizing based on the artwork and shortcuts for favorite brush widths. Another struggled to get clean thermal outlines from realistic subjects. | Measure the visible design after excluding white margins. Show the sheet grid before export. Keep three brush sizes in the editing session and separate stroke weight from detail. |
| [Tattoo Stencil Maker](https://apps.apple.com/us/app/tattoo-stencil-maker/id6743803500?platform=ipad&see-all=reviews) | Complaints about portrait outlines and paying for disappointing results sit alongside positive experiences. | Provide a portrait starting point with separately adjustable dot shading. Let artists inspect and export their own example locally. |
| [TattooPrinter](https://apps.apple.com/us/app/tattooprinter/id1661921822?platform=ipad&see-all=reviews) | A connection requirement interrupted editing. A reviewer also reported trouble with inch measurements. | Offer independent PDF creation and preserve the physical size across unit changes. Add a 50 mm verification line. |
| [INKHUNTER](https://apps.apple.com/no/app/inkhunter-ai-tattoo-design/id991558368?platform=iphone&see-all=reviews) | A reviewer missed combining their own design with their own body photo. Others needed precise shapes and proportions. | Place the current design over a chosen photo. Use a multiply blend, independent transforms and undo. |
| [Tatship](https://apps.apple.com/us/app/tattoo-design-try-on-tatship/id6746807416?platform=ipad&see-all=reviews) | Useful placement previews, with a request for finer erasing and zoom. | Retain pinch zoom and adjustable selection diameter. Add one-tap brush size recall. |
| [BlackInk](https://apps.apple.com/us/app/blackink-ai-tattoo-generator/id6741367939?platform=iphone&see-all=reviews) | A sleeve was difficult to assemble from multiple coordinated elements. | Make each component reusable. Duplicate, reflect, center or fine-tune position on either axis without re-importing. |
| [Stencify](https://play.google.com/store/apps/details?gl=us&id=com.dndapplications.stencify) | A user struggled to get the requested pattern of spaced lines. | Give direct control over dot shading. Dashed paths and user-defined spacing remain separate work. |
| [Stencil AI](https://play.google.com/store/apps/details?gl=us&id=app.stencilai.android) | A review and developer response describe the difficulty of evaluating paid generation before purchase. | Keep conversion, placement and print preparation independent of hosted generation and credits. |

The [large stencil discussion](https://www.reddit.com/r/TattooArtists/comments/xgwcba) and [print sizing discussion](https://www.reddit.com/r/TattooArtists/comments/1n1bh5w) describe manual assembly and handoffs between drawing and printing tools. These are workflow examples, with no claim about prevalence.

## Other products and useful ideas

These are advertised capabilities. The right column records implementation status in this repository.

| Product | Advertised workflow | Inkform coverage |
| --- | --- | --- |
| [TattooStencilPro](https://tattoostencilpro.app/) | Different starting points for fine outlines and realism | Fine, Bold and Portrait presets with editable controls |
| [Tiler](https://apps.apple.com/us/app/tiler-print-tattoo-stencils/id6843270374?platform=ipad) | Measure a part of the design and print at scale | Size by width or height and trim paper margins. Arbitrary region measurements remain open |
| [StencilStudio](https://apps.apple.com/us/app/stencilstudio-tattoo-stencil/id6760613806) | Preview body placement and mirror for printing | Separate layer reflection and whole-transfer reflection |
| [StencilPro](https://apps.apple.com/us/app/stencilpro-stencil-maker/id6753896745) | Repair individual lines and clear solid fills | Adjustable erase and restore selection. A freehand correction pen remains open |
| [Stencil Lab](https://apps.apple.com/us/app/stencil-lab-tattoo-stencil/id6829035272) | Combine outlines and halftone | Adjustable staggered shadow dots |
| [InkMe](https://play.google.com/store/apps/details?gl=us&hl=en&id=com.inkme.app) | Choose physical dimensions | Centimeters and inches with aspect lock |
| [Inkset](https://play.google.com/store/apps/details?id=io.tezel.inkset) | Local cleanup and weight control | Native smoothing and independent edge sensitivity and weight |
| [Stencilwright](https://play.google.com/store/apps/details?hl=es&id=com.fernhartlabs.tattoostencilmaker) | Offline A4 and Letter PDFs | Both formats with automatic orientation and tiling |
| [Stencil IQ](https://play.google.com/store/apps/details?hl=es&id=partners.format.stenciliq) | Multiple conversion treatments | Three editable profiles plus the legacy stencil |
| [Stencil Ink](https://apps.apple.com/es/app/stencil-ink/id6755662589) | Live camera placement | Still-photo placement only |
| [Trueline](https://apps.apple.com/es/app/plantilla-tatuaje-trueline/id6844987205) | Dotwork and printed line width | Dotwork and image resolution. Physical line-width measurement remains open |
| [Stenlume](https://play.google.com/store/apps/details?hl=es_MX&id=com.revjelly.stenlume) | Compare three sizes on one page | One size per export |
| [Inkd AI](https://www.inkdai.com/edit) | Edit selected regions | Local selection, extraction and erase. Generative region editing remains open |
| [TattooStencilHub](https://tattoostencilhub.com/) | Personal artwork and skin previews | Gallery imports and local placement. No prediction of healing or aging |
| [TatuaIA](https://tatuaia.app/en/) | Placement and lettering | Personal art supported. Editable typography remains open |
| [Carbon Stencil](https://carbonstencil.com/) | Body wrapping | Flat placement with translation, rotation and scaling. Surface deformation remains open |
| [InkLine](https://tattoostencilmaker.app/) | Manual cleanup and additional paper sizes | Brush selection, A4 and Letter. Larger formats remain open |

## What to validate next

1. Have artists compare original art, a line-only print and a portrait print at the same size on their thermal printers. Record missing fine strokes, merged lines and lost highlights. The PDF scale guide checks page scaling only.
2. Test a sleeve across a joint. If flat alignment fails, prioritize local curvature controls and compare placements against the same reference photo.
3. Time a revision with stray marks, a missing outline and an area that needs hatching. Compare a repair pen, line spacing controls and a three-size proof sheet against the current workflow.
