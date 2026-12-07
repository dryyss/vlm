"use client";

import { useEffect, useMemo, useRef } from "react";

type LiquidOptions = {
  /** Force de la déformation liquide, en fraction de la taille de l'image. */
  strength: number;
  /** Décalage rouge / bleu dans la trace. */
  rgbShift: number;
  /** Rayon de la bulle, en fraction du plus petit côté. */
  brush: number;
  /** Encre de la bichromie (0 à 1 par canal), ou null pour laisser l'image telle quelle. */
  ink: [number, number, number] | null;
};

type LiquidHoverImageProps = Partial<Omit<LiquidOptions, "ink">> & {
  /** Image fixe, affichée en permanence. */
  src: string;
  /** Vidéo qui ne joue que dans la trace du pinceau, sous la souris. */
  videoSrc?: string;
  /**
   * Couleur d'encre (« #rrggbb »). L'image fixe est alors imprimée en bichromie de
   * cette couleur, et seule la bulle montre la vidéo en vraies couleurs.
   */
  tint?: string;
  alt?: string;
  className?: string;
};

/**
 * Image fixe dont la trace de la souris révèle une vidéo, avec une déformation
 * liquide et un léger décalage RVB. Sur les écrans tactiles, la bulle se promène
 * toute seule sur l'image la plus proche du centre de l'écran. Sans WebGL ou si
 * l'utilisateur a demandé moins d'animations, l'image reste simplement affichée.
 */
export default function LiquidHoverImage({
  src,
  videoSrc,
  tint,
  alt = "",
  className = "",
  strength = 0.04,
  rgbShift = 0.012,
  brush = 0.16,
}: LiquidHoverImageProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const ink = useMemo(() => parseHexColor(tint), [tint]);
  const optionsRef = useRef<LiquidOptions>({ strength, rgbShift, brush, ink });

  useEffect(() => {
    optionsRef.current = { strength, rgbShift, brush, ink };
  }, [strength, rgbShift, brush, ink]);

  useEffect(() => {
    const root = rootRef.current;
    const mount = mountRef.current;
    const img = imgRef.current;
    if (!root || !mount || !img) return;
    return createLiquidHover({ root, mount, img, src, videoSrc, options: () => optionsRef.current });
  }, [src, videoSrc]);

  return (
    <div ref={rootRef} className={`relative overflow-hidden ${className}`}>
      {/* <img> natif : il sert aussi de source à la texture WebGL. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        draggable={false}
        className="absolute inset-0 h-full w-full object-cover"
        style={ink ? { filter: PRINT_FILTER } : undefined}
      />
      {/* Bichromie au repos : même rendu que le shader, qui prend le relais dès que la bulle existe. */}
      {ink && (
        <>
          <div aria-hidden className="pointer-events-none absolute inset-0 mix-blend-multiply" style={{ background: tint }} />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 mix-blend-screen"
            style={{ background: `rgb(${ink.map((channel) => Math.round(channel * 255 * PRINT_SHADOW)).join(" ")})` }}
          />
        </>
      )}
      {/* Le canvas WebGL est créé ici au premier survol, puis retiré au repos. */}
      <div ref={mountRef} aria-hidden className="pointer-events-none absolute inset-0" />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Moteur WebGL (hors React)                                                  */
/* -------------------------------------------------------------------------- */

const TRAIL_LIFE = 850; // ms avant qu'un point de la trace ait disparu
const TRAIL_SIZE = 224; // px du plus grand côté de la texture de trace
const IDLE_RELEASE = 6000; // ms de repos avant de libérer le contexte WebGL
const MAX_DPR = 2;
const SPEED_FOR_FULL_PUSH = 2.2; // tailles d'image par seconde
const AUTO_DWELL = 4500; // ms qu'une image garde la bulle avant de la passer à sa voisine de rangée
const AUTO_SETTLE = 140; // ms sans scroll avant de choisir l'image animée
const AUTO_PUSH = 3.5; // la bulle automatique est lente : on amplifie son sillage

// Impression en bichromie : niveaux de gris contrastés, multipliés par l'encre, puis les
// ombres gardent un peu d'encre (fusion « écran ») pour ne pas tomber au noir.
// Le rendu CSS (image au repos) et le shader (image dans le canvas) suivent la même recette.
const PRINT_FILTER = "grayscale(1) contrast(1.2)";
const PRINT_SHADOW = 0.24;

function parseHexColor(hex?: string): [number, number, number] | null {
  const match = /^#([0-9a-f]{6})$/i.exec(hex ?? "");
  if (!match) return null;
  const value = parseInt(match[1], 16);
  return [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

const VERTEX = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

// La texture de trace code la direction du mouvement dans R/V et l'encre dans B.
const FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vUv;
uniform sampler2D uImage;
uniform sampler2D uVideo;
uniform sampler2D uTrail;
uniform vec2 uVideoScale;
uniform vec2 uTexel;
uniform float uVideoMix;
uniform float uStrength;
uniform float uRgbShift;
uniform float uTime;
uniform vec3 uInk;
uniform float uPrint;

vec3 printed(vec3 color) {
  float gray = dot(color, vec3(0.2126, 0.7152, 0.0722));
  vec3 inked = clamp((gray - 0.5) * 1.2 + 0.5, 0.0, 1.0) * uInk;
  return inked + uInk * ${PRINT_SHADOW.toFixed(2)} * (1.0 - inked);
}

float ink(vec2 uv) {
  return texture2D(uTrail, uv).b;
}

void main() {
  // Bord vivant : la trace ondule légèrement, comme une goutte.
  vec2 wobble = vec2(
    sin(vUv.y * 13.0 + uTime * 2.3) + sin(vUv.y * 5.0 - uTime * 1.1),
    cos(vUv.x * 11.0 - uTime * 1.9) + cos(vUv.x * 4.0 + uTime * 1.3)
  ) * 0.0045;
  vec2 tuv = vUv + wobble;

  vec3 trail = texture2D(uTrail, tuv).rgb;
  float m = trail.b;
  vec2 dir = (trail.rg - 0.50196) * 2.0;

  vec2 e = uTexel * 2.0;
  vec2 edge = vec2(
    ink(tuv + vec2(e.x, 0.0)) - ink(tuv - vec2(e.x, 0.0)),
    ink(tuv + vec2(0.0, e.y)) - ink(tuv - vec2(0.0, e.y))
  );

  // L'image est entraînée dans le sens du mouvement et réfractée sur le bord.
  vec2 push = dir * m + edge * 1.6;
  vec2 uv = vUv - push * uStrength;
  vec2 split = push * uRgbShift;

  vec3 still = vec3(
    texture2D(uImage, uv + split).r,
    texture2D(uImage, uv).g,
    texture2D(uImage, uv - split).b
  );

  vec2 vuv = (uv - 0.5) * uVideoScale + 0.5;
  vec2 vsplit = split * uVideoScale;
  vec3 moving = vec3(
    texture2D(uVideo, vuv + vsplit).r,
    texture2D(uVideo, vuv).g,
    texture2D(uVideo, vuv - vsplit).b
  );

  // Avec une encre, l'image fixe est imprimée ; la vidéo reste en vraies couleurs dans la bulle.
  still = mix(still, printed(still), uPrint);

  float mask = smoothstep(0.42, 0.56, m) * uVideoMix;
  gl_FragColor = vec4(mix(still, moving, mask), 1.0);
}`;

type TrailPoint = { x: number; y: number; vx: number; vy: number; born: number };

type GLState = {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  imageTex: WebGLTexture;
  videoTex: WebGLTexture;
  trailTex: WebGLTexture;
  uniforms: Record<
    "uVideoScale" | "uTexel" | "uVideoMix" | "uStrength" | "uRgbShift" | "uTime" | "uInk" | "uPrint",
    WebGLUniformLocation | null
  >;
};

type Setup = {
  root: HTMLElement;
  mount: HTMLElement;
  img: HTMLImageElement;
  src: string;
  videoSrc?: string;
  options: () => LiquidOptions;
};

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

function isCrossOrigin(url: string) {
  try {
    return new URL(url, window.location.href).origin !== window.location.origin;
  } catch {
    return true;
  }
}

function createTexture(gl: WebGLRenderingContext) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return tex;
}

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

/* ------------------------- écrans tactiles : la scène ------------------------- */
// Sans souris, une seule image s'anime à la fois (un seul contexte WebGL, un seul
// décodage vidéo) : la plus proche du centre de l'écran.

type AutoItem = { el: HTMLElement; set: (on: boolean) => void };

const autoItems = new Set<AutoItem>();
let autoCurrent: AutoItem | null = null;
let autoSettleTimer: ReturnType<typeof setTimeout> | undefined;
let autoRotateTimer: ReturnType<typeof setInterval> | undefined;
let autoLastScroll = 0;

function electAuto() {
  const viewport = window.innerHeight;
  const candidates: { item: AutoItem; distance: number; left: number }[] = [];
  for (const item of autoItems) {
    const rect = item.el.getBoundingClientRect();
    const visible = Math.min(rect.bottom, viewport) - Math.max(rect.top, 0);
    if (rect.height > 0 && visible >= rect.height * 0.6) {
      candidates.push({ item, distance: Math.abs((rect.top + rect.bottom) / 2 - viewport / 2), left: rect.left });
    }
  }
  let next: AutoItem | null = null;
  if (candidates.length) {
    const nearest = Math.min(...candidates.map((c) => c.distance));
    // Les images d'une même rangée prennent la bulle à tour de rôle.
    const row = candidates.filter((c) => c.distance - nearest < 24).sort((a, b) => a.left - b.left);
    next = row[Math.floor(performance.now() / AUTO_DWELL) % row.length].item;
  }
  if (next === autoCurrent) return;
  autoCurrent?.set(false);
  autoCurrent = next;
  next?.set(true);
}

// On attend la fin du scroll : créer un contexte WebGL en plein défilement ferait sauter l'image.
function onAutoScroll() {
  autoLastScroll = performance.now();
  clearTimeout(autoSettleTimer);
  autoSettleTimer = setTimeout(electAuto, AUTO_SETTLE);
}

function joinAutoStage(item: AutoItem) {
  autoItems.add(item);
  if (autoItems.size === 1) {
    window.addEventListener("scroll", onAutoScroll, { passive: true });
    window.addEventListener("resize", onAutoScroll);
    autoRotateTimer = setInterval(() => {
      if (performance.now() - autoLastScroll > AUTO_SETTLE) electAuto();
    }, 500);
  }
  onAutoScroll();
  return () => {
    autoItems.delete(item);
    if (autoCurrent === item) {
      autoCurrent = null;
      item.set(false);
    }
    if (autoItems.size === 0) {
      window.removeEventListener("scroll", onAutoScroll);
      window.removeEventListener("resize", onAutoScroll);
      clearInterval(autoRotateTimer);
      clearTimeout(autoSettleTimer);
    }
  };
}

function createLiquidHover({ root, mount, img, src, videoSrc, options }: Setup) {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  let destroyed = false;
  let unsupported = false; // WebGL absent, ou image / vidéo illisible par WebGL (CORS)
  let glState: GLState | null = null;
  let frame = 0;
  let running = false;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;

  let width = 0;
  let height = 0;

  // Source de la texture image : le <img> affiché s'il est sur le même domaine,
  // sinon une copie chargée avec CORS (sans quoi WebGL refuse de la lire).
  let textureImage: HTMLImageElement | null = null;
  let textureImageLoading = false;

  let video: HTMLVideoElement | null = null;
  let videoBroken = false;
  let videoMix = 0;
  let bubbleBorn = false; // vrai pendant la première image d'une nouvelle bulle
  // On n'envoie une image vidéo au GPU que lorsqu'elle est nouvelle (quand le navigateur sait le dire).
  const canWatchFrames = "requestVideoFrameCallback" in HTMLVideoElement.prototype;
  let videoFrameWaiting = true;
  let videoFrameUploaded = false;

  // Petit canvas gardé en mémoire vive : son envoi au GPU à chaque image reste une simple copie.
  const trailCanvas = document.createElement("canvas");
  const trailCtx = trailCanvas.getContext("2d", { willReadFrequently: true });
  const coverCanvas = document.createElement("canvas");
  const coverCtx = coverCanvas.getContext("2d");

  let hovering = false; // une souris est sur l'image
  let auto = false; // écran tactile : cette image a été choisie par la scène
  let autoStart = 0;
  const autoPhase = Math.random() * Math.PI * 2; // chaque image a son propre trajet
  let clientX = 0;
  let clientY = 0;
  let presence = 0; // 0 → 1 : la bulle sous la souris
  let lastTime = 0;
  const head = { x: 0.5, y: 0.5 };
  const velocity = { x: 0, y: 0 };
  const lastPoint = { x: 0.5, y: 0.5 };
  let points: TrailPoint[] = [];

  /* ------------------------------- textures ------------------------------- */

  function sizeTrail() {
    const ratio = width / Math.max(height, 1);
    trailCanvas.width = Math.max(8, Math.round(ratio >= 1 ? TRAIL_SIZE : TRAIL_SIZE * ratio));
    trailCanvas.height = Math.max(8, Math.round(ratio >= 1 ? TRAIL_SIZE / ratio : TRAIL_SIZE));
  }

  /** Dessine l'image recadrée comme object-cover, à la taille réelle du canvas. */
  function uploadImage() {
    if (!glState || !textureImage || !coverCtx) return false;
    const { gl, canvas, imageTex } = glState;
    const iw = textureImage.naturalWidth;
    const ih = textureImage.naturalHeight;
    if (!iw || !ih) return false;

    coverCanvas.width = canvas.width;
    coverCanvas.height = canvas.height;
    const target = canvas.width / canvas.height;
    const cropW = iw / ih > target ? ih * target : iw;
    const cropH = iw / ih > target ? ih : iw / target;
    coverCtx.imageSmoothingQuality = "high";
    coverCtx.drawImage(textureImage, (iw - cropW) / 2, (ih - cropH) / 2, cropW, cropH, 0, 0, canvas.width, canvas.height);

    try {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, imageTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, coverCanvas);
      return true;
    } catch {
      unsupported = true; // image d'un autre domaine sans en-têtes CORS
      return false;
    }
  }

  function loadTextureImage() {
    if (textureImage || textureImageLoading) return;
    if (!isCrossOrigin(src)) {
      if (img.complete && img.naturalWidth > 0) {
        textureImage = img;
      } else {
        textureImageLoading = true;
        img.addEventListener(
          "load",
          () => {
            textureImageLoading = false;
            textureImage = img;
            if (hovering || auto) activate();
          },
          { once: true },
        );
      }
      return;
    }
    textureImageLoading = true;
    const copy = new Image();
    copy.crossOrigin = "anonymous";
    copy.decoding = "async";
    copy.onload = () => {
      textureImageLoading = false;
      textureImage = copy;
      if (hovering || auto) activate();
    };
    copy.onerror = () => {
      textureImageLoading = false;
      unsupported = true;
    };
    copy.src = src;
  }

  /* --------------------------------- WebGL -------------------------------- */

  function ensureGL() {
    if (glState) return true;
    if (unsupported || !textureImage || width < 2 || height < 2 || !trailCtx) return false;

    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false, stencil: false });
    if (!gl) {
      unsupported = true;
      return false;
    }

    const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
    const program = gl.createProgram();
    if (vs && fs && program) {
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
    }
    if (!vs || !fs || !program || !gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      unsupported = true;
      return false;
    }
    gl.useProgram(program);

    // Un seul triangle qui couvre tout le canvas.
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(program, "aPos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);

    // Unités de texture : 0 = image, 1 = vidéo (noire tant qu'aucune image n'est prête), 2 = trace.
    gl.activeTexture(gl.TEXTURE0);
    const imageTex = createTexture(gl);
    gl.activeTexture(gl.TEXTURE1);
    const videoTex = createTexture(gl);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0]));
    gl.activeTexture(gl.TEXTURE2);
    const trailTex = createTexture(gl);

    gl.uniform1i(gl.getUniformLocation(program, "uImage"), 0);
    gl.uniform1i(gl.getUniformLocation(program, "uVideo"), 1);
    gl.uniform1i(gl.getUniformLocation(program, "uTrail"), 2);

    canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;opacity:0";
    canvas.addEventListener("webglcontextlost", onContextLost);

    glState = {
      canvas,
      gl,
      imageTex,
      videoTex,
      trailTex,
      uniforms: {
        uVideoScale: gl.getUniformLocation(program, "uVideoScale"),
        uTexel: gl.getUniformLocation(program, "uTexel"),
        uVideoMix: gl.getUniformLocation(program, "uVideoMix"),
        uStrength: gl.getUniformLocation(program, "uStrength"),
        uRgbShift: gl.getUniformLocation(program, "uRgbShift"),
        uTime: gl.getUniformLocation(program, "uTime"),
        uInk: gl.getUniformLocation(program, "uInk"),
        uPrint: gl.getUniformLocation(program, "uPrint"),
      },
    };

    resizeGL();
    if (!uploadImage()) {
      releaseGL();
      return false;
    }
    mount.appendChild(canvas);
    return true;
  }

  function resizeGL() {
    if (!glState) return;
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    const { canvas, gl } = glState;
    canvas.width = Math.max(2, Math.round(width * dpr));
    canvas.height = Math.max(2, Math.round(height * dpr));
    gl.viewport(0, 0, canvas.width, canvas.height);
    sizeTrail();
  }

  function releaseGL() {
    if (!glState) return;
    const { canvas, gl } = glState;
    canvas.removeEventListener("webglcontextlost", onContextLost);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    canvas.remove();
    glState = null;
    videoFrameUploaded = false;
  }

  function onContextLost() {
    // Le navigateur a repris le contexte : on repart de l'image fixe.
    stop();
    releaseGL();
  }

  /* --------------------------------- vidéo -------------------------------- */

  /** Crée la vidéo et lance son téléchargement, sans la jouer. */
  function ensureVideo() {
    if (!videoSrc || videoBroken || destroyed) return null;
    if (!video) {
      video = document.createElement("video");
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.preload = "auto";
      video.setAttribute("muted", "");
      video.setAttribute("playsinline", "");
      if (isCrossOrigin(videoSrc)) video.crossOrigin = "anonymous";
      video.addEventListener("error", () => {
        videoBroken = true;
      });
      video.src = videoSrc;
      // Présente dans la page mais invisible : les navigateurs mobiles lisent plus volontiers
      // une vidéo muette quand elle fait partie du document.
      video.style.cssText = "position:absolute;width:1px;height:1px;opacity:0;pointer-events:none";
      mount.appendChild(video);
      if (canWatchFrames) {
        const onFrame = () => {
          videoFrameWaiting = true;
          video?.requestVideoFrameCallback(onFrame);
        };
        video.requestVideoFrameCallback(onFrame);
      }
    }
    return video;
  }

  function playVideo() {
    void ensureVideo()
      ?.play()
      .catch(() => undefined);
  }

  function uploadVideoFrame() {
    if (!glState || !video || videoBroken) return false;
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth) return false;
    if (canWatchFrames && videoFrameUploaded && !videoFrameWaiting) return true;
    const { gl, videoTex, uniforms } = glState;
    try {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, videoTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video);
    } catch {
      videoBroken = true; // vidéo d'un autre domaine sans en-têtes CORS
      return false;
    }
    videoFrameUploaded = true;
    videoFrameWaiting = false;
    // Même recadrage que object-cover.
    const videoRatio = video.videoWidth / video.videoHeight;
    const boxRatio = width / height;
    gl.uniform2f(
      uniforms.uVideoScale,
      videoRatio > boxRatio ? boxRatio / videoRatio : 1,
      videoRatio > boxRatio ? 1 : videoRatio / boxRatio,
    );
    return true;
  }

  /* --------------------------------- trace -------------------------------- */

  function blob(x: number, y: number, radius: number, alpha: number, vx: number, vy: number) {
    if (!trailCtx || alpha <= 0.003) return;
    const color = `${Math.round(128 + 127 * clamp(vx, -1, 1))},${Math.round(128 - 127 * clamp(vy, -1, 1))},255`;
    const gradient = trailCtx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, `rgba(${color},${alpha})`);
    gradient.addColorStop(0.3, `rgba(${color},${alpha * 0.83})`);
    gradient.addColorStop(0.55, `rgba(${color},${alpha * 0.49})`);
    gradient.addColorStop(0.8, `rgba(${color},${alpha * 0.13})`);
    gradient.addColorStop(1, `rgba(${color},0)`);
    trailCtx.fillStyle = gradient;
    trailCtx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  function drawTrail(now: number) {
    if (!trailCtx) return;
    const w = trailCanvas.width;
    const h = trailCanvas.height;
    trailCtx.fillStyle = "rgb(128,128,0)"; // aucune direction, aucune encre
    trailCtx.fillRect(0, 0, w, h);

    const radius = Math.max(2, options().brush * Math.min(w, h) * 1.85);
    for (const p of points) {
      const life = 1 - (now - p.born) / TRAIL_LIFE;
      // Chaque point porte peu d'encre : la traînée s'affine en vieillissant, comme une comète.
      if (life > 0) blob(p.x * w, p.y * h, radius * (0.6 + 0.4 * life), 0.45 * life * Math.sqrt(life), p.vx, p.vy);
    }
    blob(head.x * w, head.y * h, radius * (0.55 + 0.45 * presence), presence, velocity.x, velocity.y);
  }

  /* --------------------------------- boucle ------------------------------- */

  function tick(now: number) {
    frame = 0;
    if (destroyed || !glState) {
      running = false;
      return;
    }
    const dt = clamp((now - lastTime) / 1000, 0.001, 0.05);
    lastTime = now;

    // Cible de la bulle : la souris, sinon le trajet automatique des écrans tactiles.
    let target: { x: number; y: number } | null = null;
    if (hovering) {
      // Recalculée à chaque image : elle reste juste pendant un scroll ou un zoom.
      const rect = root.getBoundingClientRect();
      const nx = (clientX - rect.left) / Math.max(rect.width, 1);
      const ny = (clientY - rect.top) / Math.max(rect.height, 1);
      if (nx < 0 || nx > 1 || ny < 0 || ny > 1) hovering = false;
      else target = { x: nx, y: ny };
    }
    if (!target && auto) target = autoPath(now);

    if (target) {
      const follow = 1 - Math.exp(-dt * (hovering ? 22 : 6));
      const px = head.x;
      const py = head.y;
      head.x += (target.x - head.x) * follow;
      head.y += (target.y - head.y) * follow;
      const ease = 1 - Math.exp(-dt * 14);
      const push = (hovering ? 1 : AUTO_PUSH) / SPEED_FOR_FULL_PUSH;
      velocity.x += (clamp(((head.x - px) / dt) * push, -1, 1) - velocity.x) * ease;
      velocity.y += (clamp(((head.y - py) / dt) * push, -1, 1) - velocity.y) * ease;

      // On sème la trace derrière la bulle, sans trou quand elle va vite.
      const gap = Math.hypot((head.x - lastPoint.x) * width, (head.y - lastPoint.y) * height);
      const step = Math.max(3, options().brush * Math.min(width, height) * 0.45);
      if (gap > step * 0.5) {
        const count = Math.min(8, Math.max(1, Math.round(gap / step)));
        for (let i = 1; i <= count; i++) {
          const t = i / count;
          points.push({
            x: lastPoint.x + (head.x - lastPoint.x) * t,
            y: lastPoint.y + (head.y - lastPoint.y) * t,
            vx: velocity.x,
            vy: velocity.y,
            born: now,
          });
        }
        lastPoint.x = head.x;
        lastPoint.y = head.y;
      }
    } else {
      const settle = 1 - Math.exp(-dt * 8);
      velocity.x -= velocity.x * settle;
      velocity.y -= velocity.y * settle;
    }
    presence += ((target ? 1 : 0) - presence) * (1 - Math.exp(-dt * (target ? 12 : 7)));
    points = points.filter((p) => now - p.born < TRAIL_LIFE);

    const hasVideoFrame = uploadVideoFrame();
    // Vidéo déjà prête à la naissance de la bulle : elle apparaît avec elle, sans fondu d'attente.
    if (bubbleBorn && hasVideoFrame) videoMix = 1;
    bubbleBorn = false;
    videoMix += ((hasVideoFrame ? 1 : 0) - videoMix) * (1 - Math.exp(-dt * 9));

    drawTrail(now);
    const { gl, canvas, trailTex, uniforms } = glState;
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, trailTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, trailCanvas);
    gl.uniform2f(uniforms.uTexel, 1 / trailCanvas.width, 1 / trailCanvas.height);
    gl.uniform1f(uniforms.uVideoMix, videoMix);
    gl.uniform1f(uniforms.uStrength, options().strength);
    gl.uniform1f(uniforms.uRgbShift, options().rgbShift);
    gl.uniform1f(uniforms.uTime, (now / 1000) % 1000);
    const inkColor = options().ink;
    gl.uniform3f(uniforms.uInk, inkColor?.[0] ?? 1, inkColor?.[1] ?? 1, inkColor?.[2] ?? 1);
    gl.uniform1f(uniforms.uPrint, inkColor ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    canvas.style.opacity = "1";

    if (!hovering && !auto && points.length === 0 && presence < 0.01) {
      stop();
      idleTimer = setTimeout(releaseGL, IDLE_RELEASE);
      return;
    }
    frame = requestAnimationFrame(tick);
  }

  /** La trace a disparu : on rend la main à l'image fixe et on met la vidéo en pause. */
  function stop() {
    running = false;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    presence = 0;
    points = [];
    video?.pause();
    if (glState) glState.canvas.style.opacity = "0";
  }

  function activate() {
    if (destroyed || unsupported) return;
    clearTimeout(idleTimer);
    loadTextureImage();
    if (!ensureGL()) return;
    playVideo();
    if (running) return;
    running = true;
    bubbleBorn = true;
    lastTime = performance.now();
    frame = requestAnimationFrame(tick);
  }

  /* ---------------------------- écrans tactiles --------------------------- */

  /** Trajet lent en forme de huit, propre à chaque image. */
  function autoPath(now: number) {
    const t = (now - autoStart) / 1000;
    return {
      x: 0.5 + 0.27 * Math.sin(t * 0.9 + autoPhase),
      y: 0.46 + 0.25 * Math.sin(t * 0.61 + autoPhase * 1.7),
    };
  }

  function setAuto(on: boolean) {
    if (destroyed || auto === on) return;
    auto = on;
    // Repère pour le style de la vignette (cadre rouge, comme au survol).
    root.toggleAttribute("data-liquid-live", on);
    if (!on) return;
    autoStart = performance.now();
    if (presence < 0.05 && !hovering) {
      const start = autoPath(autoStart);
      head.x = lastPoint.x = start.x;
      head.y = lastPoint.y = start.y;
      velocity.x = velocity.y = 0;
    }
    activate();
  }

  /* -------------------------------- souris -------------------------------- */

  function track(event: PointerEvent) {
    if (event.pointerType === "touch" || reducedMotion.matches) return;
    clientX = event.clientX;
    clientY = event.clientY;
    if (hovering) return;
    hovering = true;
    // La bulle naît sous la souris, pas à son ancienne position.
    if (presence < 0.05) {
      const rect = root.getBoundingClientRect();
      head.x = lastPoint.x = clamp((clientX - rect.left) / Math.max(rect.width, 1), 0, 1);
      head.y = lastPoint.y = clamp((clientY - rect.top) / Math.max(rect.height, 1), 0, 1);
      velocity.x = velocity.y = 0;
    }
    activate();
  }

  function leave() {
    hovering = false;
  }

  root.addEventListener("pointerenter", track);
  root.addEventListener("pointermove", track);
  root.addEventListener("pointerleave", leave);
  root.addEventListener("pointercancel", leave);

  const observer = new ResizeObserver(() => {
    // offsetWidth ignore les transformations CSS (zoom au survol) : la texture reste stable.
    const w = root.offsetWidth;
    const h = root.offsetHeight;
    if (w === width && h === height) return;
    width = w;
    height = h;
    if (glState) {
      resizeGL();
      uploadImage();
    }
  });
  observer.observe(root);
  width = root.offsetWidth;
  height = root.offsetHeight;

  /* ----------------------------- préchargement ---------------------------- */

  // À la souris, l'extrait se télécharge dès que la vignette approche de l'écran :
  // au premier survol, la bulle montre la vidéo tout de suite au lieu d'attendre
  // le réseau. Au tactile, rien n'est préchargé : seule la vignette qui prend la
  // bulle charge son extrait. Rien du tout avec les animations réduites ou quand
  // le visiteur économise ses données.
  let warmup: IntersectionObserver | null = null;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } })
    .connection;
  const frugal = Boolean(connection?.saveData) || /2g/.test(connection?.effectiveType ?? "");
  const canHover = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  if (videoSrc && canHover && !frugal && !reducedMotion.matches && "IntersectionObserver" in window) {
    warmup = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        warmup?.disconnect();
        warmup = null;
        ensureVideo();
      },
      { rootMargin: "300px 0px" },
    );
    warmup.observe(root);
  }

  // Pas de survol possible (téléphone, tablette) : l'image rejoint la scène automatique.
  const leaveAutoStage =
    videoSrc && window.matchMedia("(hover: none)").matches && !frugal && !reducedMotion.matches
      ? joinAutoStage({ el: root, set: setAuto })
      : null;

  return () => {
    leaveAutoStage?.();
    destroyed = true;
    root.removeAttribute("data-liquid-live");
    clearTimeout(idleTimer);
    observer.disconnect();
    warmup?.disconnect();
    root.removeEventListener("pointerenter", track);
    root.removeEventListener("pointermove", track);
    root.removeEventListener("pointerleave", leave);
    root.removeEventListener("pointercancel", leave);
    stop();
    releaseGL();
    if (video) {
      video.remove();
      video.removeAttribute("src");
      video.load();
      video = null;
    }
  };
}
