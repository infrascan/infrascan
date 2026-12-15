import type { SpriteFrame, SpritesheetData } from "./types";

/**
 * Where an icon sits: which texture, and the corners of its rectangle as fractions of that texture.
 */
export interface IconLocation {
  page: number;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

export interface SpritesheetSource {
  /** The spritesheet's data, or the URL of its JSON file. */
  data: SpritesheetData | string;
  /**
   * The spritesheet's image, or its URL. Without it, the image is the one the data names, found relative to the
   * data's URL.
   */
  image?: string | TexImageSource;
}

const DYNAMIC_CELL = 128;
const DYNAMIC_SIZE = 2048;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    if (!url.startsWith("data:")) {
      image.crossOrigin = "anonymous";
    }
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load image ${url}`));
    image.src = url;
  });
}

/**
 * Whether an icon name can only be the address of an image, as opposed to a frame of a spritesheet.
 */
function looksLikeUrl(name: string): boolean {
  return (
    /^(data:|blob:|https?:|\.{0,2}\/)/.test(name) || /\.\w{2,5}$/.test(name)
  );
}

/**
 * The textures icons are drawn from. Spritesheets are each one texture. An icon given as an image URL is loaded and
 * drawn into a shared texture built up in the page, so that however many separate images a graph uses, drawing its
 * nodes still takes one call per texture, not one per image.
 */
export class IconAtlas {
  private gl: WebGL2RenderingContext;

  private textures: WebGLTexture[] = [];

  private frames = new Map<string, IconLocation>();

  private pending = new Set<string>();

  private failed = new Set<string>();

  private dynamicPage = -1;

  private dynamicCanvas: HTMLCanvasElement | undefined;

  private dynamicCount = 0;

  private dynamicDirty = false;

  /** Called when icons that were not available before have become so. */
  onChange: (() => void) | undefined;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
  }

  get pageCount(): number {
    return this.textures.length;
  }

  texture(page: number): WebGLTexture {
    return this.textures[page];
  }

  /**
   * @param smallest size in pixels of the smallest icon in the image
   */
  private upload(
    source: TexImageSource,
    smallest: number,
    texture?: WebGLTexture,
  ): WebGLTexture {
    const { gl } = this;
    const target = texture ?? (gl.createTexture() as WebGLTexture);
    gl.bindTexture(gl.TEXTURE_2D, target);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      gl.LINEAR_MIPMAP_LINEAR,
    );
    // Shrunk far enough, neighbouring icons blur into each other. Stop shrinking while an icon is still a few
    // pixels across: a node drawn smaller than that takes its icon's overall colour, which is what is wanted.
    gl.texParameterf(
      gl.TEXTURE_2D,
      gl.TEXTURE_MAX_LOD,
      Math.max(0, Math.floor(Math.log2(Math.max(smallest, 1))) - 3),
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return target;
  }

  /**
   * Adds a spritesheet. Its frames can be used as icons by name once the returned promise settles. A frame takes the
   * place of an earlier one with the same name.
   */
  async addSpritesheet(source: SpritesheetSource): Promise<void> {
    let { data } = source;
    let base: string | undefined;
    if (typeof data === "string") {
      base = new URL(data, document.baseURI).href;
      const response = await fetch(base);
      if (!response.ok) {
        throw new Error(`Could not load spritesheet ${base}`);
      }
      data = (await response.json()) as SpritesheetData;
    }
    let image = source.image ?? data.meta?.image;
    if (image == null) {
      throw new Error("The spritesheet names no image");
    }
    if (typeof image === "string") {
      image = await loadImage(new URL(image, base ?? document.baseURI).href);
    }
    const sheet = data;
    const frameOf = (name: string): SpriteFrame => {
      const entry = sheet.frames[name];
      return "frame" in entry ? entry.frame : entry;
    };
    const names = Object.keys(sheet.frames);
    let smallest = Infinity;
    names.forEach((name) => {
      smallest = Math.min(smallest, frameOf(name).w, frameOf(name).h);
    });
    const page = this.textures.length;
    this.textures.push(this.upload(image, smallest));
    const width = sheet.meta?.size?.w ?? (image as HTMLImageElement).width;
    const height = sheet.meta?.size?.h ?? (image as HTMLImageElement).height;
    names.forEach((name) => {
      const frame = frameOf(name);
      this.frames.set(name, {
        page,
        u0: frame.x / width,
        v0: frame.y / height,
        u1: (frame.x + frame.w) / width,
        v1: (frame.y + frame.h) / height,
      });
    });
    this.onChange?.();
  }

  /**
   * Where the icon is, if it is ready to draw. An icon that names no spritesheet frame and looks like a URL starts
   * loading the first time it is asked for, and `onChange` is called when it arrives.
   */
  locate(icon: string): IconLocation | undefined {
    const found = this.frames.get(icon);
    if (found != null) {
      return found;
    }
    if (
      looksLikeUrl(icon) &&
      !this.pending.has(icon) &&
      !this.failed.has(icon)
    ) {
      this.pending.add(icon);
      loadImage(icon)
        .then((image) => this.addDynamic(icon, image))
        .catch((error: Error) => {
          this.failed.add(icon);
          console.warn(error.message);
        })
        .finally(() => this.pending.delete(icon));
    }
    return undefined;
  }

  private addDynamic(icon: string, image: HTMLImageElement) {
    const perRow = DYNAMIC_SIZE / DYNAMIC_CELL;
    if (this.dynamicCount >= perRow * perRow) {
      this.failed.add(icon);
      console.warn(
        `Too many separate icon images to draw ${icon}: build them into a spritesheet instead`,
      );
      return;
    }
    if (this.dynamicCanvas == null) {
      this.dynamicCanvas = document.createElement("canvas");
      this.dynamicCanvas.width = DYNAMIC_SIZE;
      this.dynamicCanvas.height = DYNAMIC_SIZE;
    }
    const context = this.dynamicCanvas.getContext("2d");
    if (context == null) {
      return;
    }
    const slot = this.dynamicCount;
    this.dynamicCount += 1;
    // Each image is fitted inside its cell, with a margin so neighbours do not bleed in when the texture is shrunk.
    const margin = 4;
    const room = DYNAMIC_CELL - margin * 2;
    const natural = Math.max(image.naturalWidth, image.naturalHeight) || room;
    const scale = room / natural;
    const width = (image.naturalWidth || room) * scale;
    const height = (image.naturalHeight || room) * scale;
    const cellX = (slot % perRow) * DYNAMIC_CELL;
    const cellY = Math.floor(slot / perRow) * DYNAMIC_CELL;
    context.drawImage(
      image,
      cellX + (DYNAMIC_CELL - width) / 2,
      cellY + (DYNAMIC_CELL - height) / 2,
      width,
      height,
    );
    this.frames.set(icon, {
      page: this.dynamicPage === -1 ? this.textures.length : this.dynamicPage,
      u0: (cellX + margin) / DYNAMIC_SIZE,
      v0: (cellY + margin) / DYNAMIC_SIZE,
      u1: (cellX + DYNAMIC_CELL - margin) / DYNAMIC_SIZE,
      v1: (cellY + DYNAMIC_CELL - margin) / DYNAMIC_SIZE,
    });
    if (this.dynamicPage === -1) {
      this.dynamicPage = this.textures.length;
      this.textures.push(this.gl.createTexture() as WebGLTexture);
    }
    // Several images often arrive together: upload the texture once for all of them.
    if (!this.dynamicDirty) {
      this.dynamicDirty = true;
      requestAnimationFrame(() => {
        this.dynamicDirty = false;
        try {
          this.upload(
            this.dynamicCanvas as HTMLCanvasElement,
            DYNAMIC_CELL,
            this.textures[this.dynamicPage],
          );
        } catch (error) {
          console.warn(
            "Icon images could not be used. Images from another site must be served with CORS headers.",
            error,
          );
        }
        this.onChange?.();
      });
    }
  }

  destroy() {
    this.textures.forEach((texture) => this.gl.deleteTexture(texture));
    this.textures = [];
    this.frames.clear();
  }
}
