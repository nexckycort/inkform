export const modes = {
  'Edit design': 'Editar diseño',
  'From references': 'Usar referencias',
  Blend: 'Combinar',
  'Edit selection': 'Editar selección',
  'Fill gaps': 'Rellenar huecos',
  Expand: 'Ampliar',
  Redesign: 'Rediseñar',
  'Cover-up': 'Cubrir tatuaje',
  'Change style': 'Cambiar estilo',
  Lettering: 'Texto',
  Enhance: 'Mejorar',
} as const

export const ai = {
  ...modes,
  'AI editing': 'Edición con IA',
  'Describe a change to the visible canvas.':
    'Describe un cambio en la parte visible del lienzo.',
  'Create a new design from 1–4 photos. Your canvas stays on this device.':
    'Crea un diseño a partir de 1 a 4 fotos. El lienzo se queda en este dispositivo.',
  'Combine the visible canvas with 1–4 references. Describe which elements to keep.':
    'Combina el lienzo visible con 1 a 4 referencias. Indica qué elementos conservar.',
  'In Brush, choose Select. Paint the area to change and return here without extracting it.':
    'En Pincel, elige Seleccionar. Pinta la zona que quieres cambiar y vuelve aquí sin extraerla.',
  'Choose Select in Brush, paint the gap and return here to reconstruct it.':
    'En Pincel, elige Seleccionar. Pinta el hueco y vuelve aquí para reconstruirlo.',
  'Continue the design into a new border on all four sides. The center may be scaled down to fit.':
    'Extiende el diseño por los cuatro lados. El centro puede reducirse para que quepa.',
  'Keep the subject and explore a new composition.':
    'Conserva el motivo y explora una nueva composición.',
  'Start with a photo of the existing tattoo on the canvas. Review the proposed coverage with an artist.':
    'Abre en el lienzo una foto del tatuaje actual. Revisa la propuesta con un tatuador.',
  'Choose a tattoo style or describe your own.':
    'Elige un estilo de tatuaje o describe el tuyo.',
  'Type the exact words in quotes and describe the lettering. Check the spelling before using a result.':
    'Escribe el texto exacto entre comillas y describe las letras. Revisa la ortografía antes de usar el resultado.',
  'Restore fine detail with the model, then resize locally up to 2×, with a 4096 px limit.':
    'Recupera detalles finos con el modelo y amplía la imagen en el dispositivo hasta el doble, con un límite de 4096 px.',
  'the entire visible canvas': 'todo el lienzo visible',
  'a mask': 'una máscara',
  reference: 'referencia',
  references: 'referencias',
  'your prompt': 'tus instrucciones',
  'Check the selected images or brush area.':
    'Revisa las imágenes seleccionadas o la zona pintada.',
  'Missing design.': 'Falta el diseño.',
  'Missing edit mask.': 'Falta la máscara de edición.',
  'Invalid server model list.':
    'La lista de modelos del servidor no es válida.',
  'Invalid model response.': 'La respuesta del modelo no es válida.',
  'Generation failed.': 'No se pudo generar la imagen.',
  'Continue the surrounding shapes.': 'Continúa las formas circundantes.',
  'Follow the existing style.': 'Mantén el estilo actual.',
  'Preserve the original design.': 'Conserva el diseño original.',
  'Could not complete the edit.': 'No se pudo completar la edición.',
  'Update the Inkform gateway to use these editing tools.':
    'Actualiza el servidor de Inkform para usar estas herramientas de edición.',
  'Could not open reference.': 'No se pudo abrir la referencia.',
  'Generating with {model}…': 'Generando con {model}…',
  'Reconnect with a valid access code.':
    'Vuelve a conectarte con un código de acceso válido.',
  'Check the inputs. Use smaller photos or fewer references (24 MB total).':
    'Revisa los archivos. Usa fotos más pequeñas o menos referencias (24 MB en total).',
  'The model could not complete this edit.':
    'El modelo no pudo completar la edición.',
  'Canceled.': 'Cancelado.',
  'Generation issues': 'Problemas al generar',
  'Enlarging locally…': 'Ampliando en el dispositivo…',
  'Local upscale': 'Ampliación local',
  'Use references, fill a selection or change styles. Only Generate sends images.':
    'Usa referencias, rellena una selección o cambia de estilo. Solo se envían imágenes al pulsar Generar.',
  'Open AI tools': 'Abrir herramientas de IA',
  'Upscale offline · {size}': 'Ampliar sin conexión · {size}',
  'At maximum resolution': 'Resolución máxima alcanzada',
  'Upscale offline': 'Ampliar sin conexión',
  'Resize and sharpen visible layers into one image. Undo restores the layers.':
    'Se combinarán las capas visibles en una imagen más grande y nítida. Deshacer restaura las capas.',
  Upscale: 'Ampliar',
  'Choose a result': 'Elige un resultado',
  'Cancel and close': 'Cancelar y cerrar',
  'Connect to a private Inkform gateway. Enter the server access code here. Keep the provider key on the server.':
    'Conéctate a un servidor privado de Inkform. Introduce aquí el código de acceso. Mantén la clave del proveedor en el servidor.',
  'Server address': 'Dirección del servidor',
  'Access code': 'Código de acceso',
  'Check the server address and access code.':
    'Comprueba la dirección del servidor y el código de acceso.',
  'Using a result replaces the canvas with one layer. Undo restores the previous design.':
    'Al usar un resultado, el lienzo se reemplaza por una sola capa. Deshacer restaura el diseño anterior.',
  'Use this result': 'Usar este resultado',
  'Back to settings': 'Volver a los ajustes',
  'Remove {number}': 'Quitar {number}',
  'Add reference · {count}/4': 'Añadir referencia · {count}/4',
  'Opening reference…': 'Abriendo referencia…',
  'Fine line': 'Línea fina',
  Blackwork: 'Blackwork',
  Traditional: 'Tradicional',
  Watercolor: 'Acuarela',
  Prompt: 'Instrucciones',
  'Describe your design…': 'Describe tu diseño…',
  Models: 'Modelos',
  'Generate sends {inputs} to {url} and each selected model. Each request may cost money, even if canceled.':
    'Al pulsar Generar se enviará lo siguiente a {url} y a cada modelo seleccionado: {inputs}. Cada solicitud puede tener un costo, incluso si se cancela.',
  'Generate ({count})': 'Generar ({count})',
  'Preparing images…': 'Preparando imágenes…',
  'Change server': 'Cambiar servidor',
  'Connecting…': 'Conectando…',
  Connect: 'Conectar',
} as const
