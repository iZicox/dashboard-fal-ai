/**
 * Plantillas de anuncios para redes sociales de una tienda online.
 *
 * Todas parten de la foto real del producto (imagen de referencia obligatoria) y
 * piden al modelo que la respete tal cual: en e-commerce el anuncio tiene que
 * enseñar el producto que se vende, no una versión inventada.
 *
 * Modelos: Nano Banana 2.1 (consistencia de producto, texto e infografías, formatos
 * 4:5 y 9:16) y GPT Image 2 para la plantilla con más texto (tipografía exacta).
 */

export interface SeedVariable {
  key: string;
  label: string;
  type: 'text' | 'textarea';
  defaultValue: string;
  placeholder: string;
  required: boolean;
}

export interface SeedImageSlot {
  id: string;
  label: string;
  required: boolean;
}

export interface SeedTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  modelId: string;
  mode: 'text-to-image' | 'image-to-image';
  prompt: string;
  variables: SeedVariable[];
  params: Record<string, string | number | boolean>;
  images: SeedImageSlot[];
}

export const SOCIAL_ADS_CATEGORY = 'Anuncios redes sociales';

const text = (key: string, label: string, placeholder: string, defaultValue = ''): SeedVariable => ({
  key,
  label,
  type: 'text',
  defaultValue,
  placeholder,
  required: defaultValue === '',
});

const PRODUCT = text('producto', 'Producto', 'p. ej. botella de sérum facial de vidrio ámbar con gotero');

/** Frase común: el producto debe salir igual que en la foto. */
const KEEP_PRODUCT =
  'Usa el producto de la imagen de referencia ({{producto}}) tal cual es: misma forma, proporciones, colores, materiales, etiqueta, logotipo y textos del envase; no lo redibujes ni cambies su diseño.';
const NO_EXTRA_TEXT = 'Sin texto, sin marcas de agua y sin logotipos inventados.';
const EXACT_TEXT = 'Escribe exactamente esos textos, en español, con tildes y sin faltas de ortografía; no añadas ningún otro texto.';

const productPhoto = (id: string): SeedImageSlot => ({ id, label: 'Foto del producto', required: true });

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const socialAdTemplates: SeedTemplate[] = [
  {
    id: id(101),
    name: 'Anuncio lifestyle: producto en escena (4:5)',
    description:
      'El producto real dentro de una escena cotidiana que conecta con tu cliente ideal. Sin texto, para añadir el copy en el propio anuncio. Formato de feed de Instagram y Facebook.',
    category: SOCIAL_ADS_CATEGORY,
    modelId: 'nano-banana-2.1',
    mode: 'image-to-image',
    prompt: [
      'Fotografía publicitaria vertical 4:5 para un anuncio en redes sociales de una tienda online.',
      KEEP_PRODUCT,
      'Escena: {{escena}}, pensada para {{cliente_ideal}}.',
      'El producto aparece en uso o en su contexto natural, en primer plano y bien enfocado, ocupando aproximadamente un tercio de la imagen, con el fondo ligeramente desenfocado.',
      'Iluminación: {{luz}}. Paleta de colores: {{paleta}}.',
      'Aspecto de fotografía real hecha con cámara profesional, colores naturales, sombras y reflejos coherentes.',
      'Deja aire en la parte superior para poder poner texto encima después.',
      NO_EXTRA_TEXT,
    ].join(' '),
    variables: [
      PRODUCT,
      text('escena', 'Escena', 'p. ej. una cocina luminosa por la mañana, con el desayuno en la mesa'),
      text('cliente_ideal', 'Cliente ideal', 'p. ej. madres jóvenes que cuidan su alimentación', 'adultos jóvenes urbanos'),
      text('luz', 'Iluminación', '', 'luz natural cálida de mañana'),
      text('paleta', 'Paleta de colores', '', 'tonos cálidos y naturales'),
    ],
    params: { aspect_ratio: '4:5', resolution: '2K', num_images: 1, output_format: 'png' },
    images: [productPhoto(id(201))],
  },
  {
    id: id(102),
    name: 'Anuncio de oferta con texto (1:1)',
    description:
      'Promoción con titular grande, texto secundario y botón de llamada a la acción, con tu logotipo si lo añades. Usa GPT Image 2, el modelo que mejor escribe texto exacto.',
    category: SOCIAL_ADS_CATEGORY,
    modelId: 'gpt-image-2',
    mode: 'image-to-image',
    prompt: [
      'Diseño de anuncio cuadrado 1:1 para redes sociales de una tienda online, estilo {{estilo}}, con los colores de marca {{colores_marca}}.',
      'El producto es el de la primera imagen de referencia ({{producto}}): respeta exactamente su forma, colores, etiqueta y logotipo, sin redibujarlo.',
      'Si hay una segunda imagen de referencia, es el logotipo de la marca: colócalo pequeño en una esquina superior, sin deformarlo ni cambiar sus colores.',
      'Composición: el producto grande en el centro o a la derecha, con una sombra realista.',
      'Titular grande y muy legible: "{{titular}}".',
      'Debajo, en letra más pequeña: "{{detalle}}".',
      'Un botón con esquinas redondeadas que diga: "{{cta}}".',
      EXACT_TEXT,
      'Jerarquía visual clara, buen contraste entre texto y fondo y márgenes amplios: nada pegado a los bordes.',
    ].join(' '),
    variables: [
      PRODUCT,
      text('titular', 'Titular', 'p. ej. -30 % en toda la colección'),
      text('detalle', 'Texto secundario', 'p. ej. Solo hasta el domingo · Envío gratis'),
      text('cta', 'Botón (llamada a la acción)', '', 'Compra ahora'),
      text('colores_marca', 'Colores de marca', '', 'negro y amarillo intenso'),
      text('estilo', 'Estilo', '', 'moderno, limpio y llamativo'),
    ],
    params: { image_size: 'square_hd', quality: 'high', num_images: 1, output_format: 'png' },
    images: [productPhoto(id(202)), { id: id(203), label: 'Logotipo (opcional)', required: false }],
  },
  {
    id: id(103),
    name: 'Anuncio para Stories y Reels (9:16)',
    description:
      'Vertical a pantalla completa con el producto como protagonista y un titular corto. Deja libres arriba y abajo las zonas que tapa la interfaz de Instagram y TikTok.',
    category: SOCIAL_ADS_CATEGORY,
    modelId: 'nano-banana-2.1',
    mode: 'image-to-image',
    prompt: [
      'Anuncio vertical 9:16 a pantalla completa para Instagram Stories, Reels y TikTok de una tienda online, estilo {{estilo}}.',
      KEEP_PRODUCT,
      'Coloca el producto grande en el centro de la imagen, ligeramente inclinado, con una sombra realista y sensación de movimiento.',
      'Fondo: {{fondo}}. Paleta de colores: {{paleta}}.',
      'Zonas seguras: deja vacío el 14 % superior y el 20 % inferior de la imagen, donde la aplicación muestra el perfil y los botones; no pongas texto ni partes importantes del producto en esas franjas.',
      'Titular corto y muy legible en el tercio superior, justo por debajo de la franja reservada: "{{titular}}".',
      'Escribe exactamente ese texto, en español, con tildes y sin faltas de ortografía. No añadas ningún otro texto ni marcas de agua.',
    ].join(' '),
    variables: [
      PRODUCT,
      text('titular', 'Titular (corto)', 'p. ej. Tu piel, en 7 días'),
      text('fondo', 'Fondo', '', 'color sólido con un degradado suave y formas orgánicas'),
      text('paleta', 'Paleta de colores', '', 'colores vivos de la marca'),
      text('estilo', 'Estilo', '', 'dinámico y moderno'),
    ],
    params: { aspect_ratio: '9:16', resolution: '2K', num_images: 1, output_format: 'png' },
    images: [productPhoto(id(204))],
  },
  {
    id: id(104),
    name: 'Estilo UGC: cliente con el producto (4:5)',
    description:
      'Parece una foto hecha con el móvil por un cliente real usando el producto. El contenido con estilo UGC suele funcionar muy bien como anuncio en Instagram y TikTok.',
    category: SOCIAL_ADS_CATEGORY,
    modelId: 'nano-banana-2.1',
    mode: 'image-to-image',
    prompt: [
      'Foto de estilo UGC (contenido generado por usuarios) para un anuncio en redes sociales, formato vertical 4:5:',
      'parece hecha con la cámara de un móvil por un cliente real, nada de estudio.',
      'Persona: {{persona}}, {{situacion}}, en {{lugar}}.',
      'Sostiene o usa el producto de la imagen de referencia ({{producto}}), que debe verse con claridad y ser idéntico al original: misma forma, colores, etiqueta y logotipo.',
      'Luz natural de interior, encuadre algo informal, la profundidad de campo típica de un móvil, piel y manos realistas con textura natural (sin retoque excesivo) y una expresión espontánea.',
      NO_EXTRA_TEXT,
    ].join(' '),
    variables: [
      PRODUCT,
      text('persona', 'Persona', 'p. ej. una mujer de unos 30 años con un jersey de punto'),
      text('situacion', 'Qué está haciendo', 'p. ej. aplicándose el sérum frente al espejo del baño'),
      text('lugar', 'Lugar', '', 'su casa, con decoración real y algo de desorden natural'),
    ],
    params: { aspect_ratio: '4:5', resolution: '2K', num_images: 1, output_format: 'png' },
    images: [productPhoto(id(205))],
  },
  {
    id: id(105),
    name: 'Beneficios del producto con iconos (4:5)',
    description:
      'El producto en el centro y tres beneficios con iconos alrededor. Explica de un vistazo por qué comprarlo.',
    category: SOCIAL_ADS_CATEGORY,
    modelId: 'nano-banana-2.1',
    mode: 'image-to-image',
    prompt: [
      'Infografía publicitaria vertical 4:5 para redes sociales de una tienda online, diseño limpio y moderno con los colores de marca {{colores_marca}}.',
      'En el centro, el producto de la imagen de referencia ({{producto}}), idéntico al original (misma forma, colores, etiqueta y logotipo), con una sombra suave.',
      'Arriba, el titular: "{{titular}}".',
      'Alrededor del producto, tres bloques de beneficio, cada uno con un icono sencillo de línea y una línea fina que lo une al producto. Los textos de los bloques son: "{{beneficio_1}}", "{{beneficio_2}}" y "{{beneficio_3}}".',
      EXACT_TEXT,
      'Tipografía sans serif muy legible, buen contraste y márgenes amplios.',
    ].join(' '),
    variables: [
      PRODUCT,
      text('titular', 'Titular', 'p. ej. ¿Por qué te va a encantar?'),
      text('beneficio_1', 'Beneficio 1', 'p. ej. Hidrata 24 horas'),
      text('beneficio_2', 'Beneficio 2', 'p. ej. Ingredientes 100 % naturales'),
      text('beneficio_3', 'Beneficio 3', 'p. ej. Apto para piel sensible'),
      text('colores_marca', 'Colores de marca', '', 'blanco, verde salvia y negro'),
    ],
    params: { aspect_ratio: '4:5', resolution: '2K', num_images: 1, output_format: 'png' },
    images: [productPhoto(id(206))],
  },
  {
    id: id(106),
    name: 'Bodegón de producto para catálogo (1:1)',
    description:
      'Foto de producto de estudio, limpia y premium, sobre un pedestal y un fondo de color. Sirve para anuncios de catálogo y carruseles.',
    category: SOCIAL_ADS_CATEGORY,
    modelId: 'nano-banana-2.1',
    mode: 'image-to-image',
    prompt: [
      'Fotografía de producto de estudio de estilo premium y minimalista, formato cuadrado 1:1, para anuncios de catálogo y carruseles en redes sociales.',
      'El producto de la imagen de referencia ({{producto}}), idéntico al original (misma forma, proporciones, colores, materiales, etiqueta y logotipo),',
      'colocado sobre {{pedestal}}, centrado y ocupando cerca del 60 % del encuadre.',
      'Fondo liso de color {{color_fondo}}. Atrezo: {{atrezo}}. Iluminación: {{luz}}.',
      'Máxima nitidez en el producto, reflejos y sombras realistas, aspecto de fotografía comercial de alta gama.',
      NO_EXTRA_TEXT,
    ].join(' '),
    variables: [
      PRODUCT,
      text('color_fondo', 'Color de fondo', '', 'beige arena'),
      text('pedestal', 'Pedestal o superficie', '', 'un pedestal cilíndrico de yeso'),
      text('atrezo', 'Atrezo', '', 'unos pocos elementos decorativos relacionados con el producto, sin quitarle protagonismo'),
      text('luz', 'Iluminación', '', 'luz de estudio suave y lateral, con sombras definidas'),
    ],
    params: { aspect_ratio: '1:1', resolution: '2K', num_images: 1, output_format: 'png' },
    images: [productPhoto(id(207))],
  },
  {
    id: id(107),
    name: 'Campaña de temporada: Black Friday, Navidad… (4:5)',
    description:
      'El producto ambientado en una fecha señalada, con el texto de la promoción. Cambia la temporada y el mensaje para reutilizarla todo el año.',
    category: SOCIAL_ADS_CATEGORY,
    modelId: 'nano-banana-2.1',
    mode: 'image-to-image',
    prompt: [
      'Anuncio de campaña de {{temporada}} para redes sociales de una tienda online, formato vertical 4:5.',
      'Ambientación: {{ambientacion}}.',
      'Protagonista: el producto de la imagen de referencia ({{producto}}), idéntico al original (misma forma, colores, etiqueta y logotipo), bien iluminado y en primer plano.',
      'Texto principal grande y muy legible: "{{titular}}".',
      'Texto secundario más pequeño: "{{detalle}}".',
      'Un botón con esquinas redondeadas que diga: "{{cta}}".',
      EXACT_TEXT,
      'Diseño festivo pero elegante, con buen contraste y márgenes amplios; el producto debe destacar más que la decoración.',
    ].join(' '),
    variables: [
      PRODUCT,
      text('temporada', 'Temporada o fecha', 'p. ej. Black Friday'),
      text('ambientacion', 'Ambientación', 'p. ej. fondo negro elegante con destellos dorados y cintas de regalo'),
      text('titular', 'Titular', 'p. ej. BLACK FRIDAY · -40 %'),
      text('detalle', 'Texto secundario', 'p. ej. Hasta el lunes 1 de diciembre'),
      text('cta', 'Botón (llamada a la acción)', '', 'Compra ahora'),
    ],
    params: { aspect_ratio: '4:5', resolution: '2K', num_images: 1, output_format: 'png' },
    images: [productPhoto(id(208))],
  },
  {
    id: id(108),
    name: 'Problema y solución: antes y después (1:1)',
    description:
      'Imagen dividida en dos: a la izquierda el problema, a la derecha el resultado con tu producto. Ojo: Meta restringe los «antes y después» en salud, pérdida de peso y algunos cosméticos.',
    category: SOCIAL_ADS_CATEGORY,
    modelId: 'nano-banana-2.1',
    mode: 'image-to-image',
    prompt: [
      'Anuncio cuadrado 1:1 para redes sociales de una tienda online, con la imagen dividida verticalmente en dos mitades separadas por una línea fina.',
      'Mitad izquierda: {{problema}}, con tonos algo más apagados.',
      'Mitad derecha: {{solucion}}, con una luz más limpia y luminosa y el producto de la imagen de referencia ({{producto}}) bien visible e idéntico al original (misma forma, colores, etiqueta y logotipo).',
      'Arriba de cada mitad, una etiqueta pequeña: "{{etiqueta_antes}}" a la izquierda y "{{etiqueta_despues}}" a la derecha.',
      EXACT_TEXT,
      'Mismo encuadre y punto de vista en las dos mitades para que la comparación sea creíble; aspecto de fotografía real.',
    ].join(' '),
    variables: [
      PRODUCT,
      text('problema', 'Problema (antes)', 'p. ej. una encimera de cocina con manchas de grasa'),
      text('solucion', 'Solución (después)', 'p. ej. la misma encimera reluciente tras usar el limpiador'),
      text('etiqueta_antes', 'Etiqueta izquierda', '', 'Antes'),
      text('etiqueta_despues', 'Etiqueta derecha', '', 'Después'),
    ],
    params: { aspect_ratio: '1:1', resolution: '2K', num_images: 1, output_format: 'png' },
    images: [productPhoto(id(209))],
  },
];
