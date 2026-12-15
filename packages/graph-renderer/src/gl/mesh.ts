export interface Attribute {
  location: number;
  size: number;
  /** `gl.FLOAT` or `gl.UNSIGNED_BYTE`. Bytes are read as fractions from 0 to 1. */
  type: number;
  offset: number;
}

/**
 * A shape drawn many times over: a small mesh, and a buffer holding one row of attributes for each copy.
 */
export class InstancedMesh {
  private gl: WebGL2RenderingContext;

  private vao: WebGLVertexArrayObject;

  private meshBuffer: WebGLBuffer;

  private instanceBuffer: WebGLBuffer;

  private ownsInstances: boolean;

  private vertexCount: number;

  private mode: number;

  private capacity = 0;

  private first = 0;

  private stride: number;

  private attributes: Attribute[];

  /**
   * @param mesh pairs of numbers, one pair per vertex, bound to attribute 0
   * @param shared draw from another mesh's rows instead of holding its own
   */
  constructor(
    gl: WebGL2RenderingContext,
    mesh: Float32Array,
    mode: number,
    stride: number,
    attributes: Attribute[],
    shared?: InstancedMesh,
  ) {
    this.gl = gl;
    this.mode = mode;
    this.stride = stride;
    this.attributes = attributes;
    this.vertexCount = mesh.length / 2;
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    gl.bindVertexArray(this.vao);

    this.meshBuffer = gl.createBuffer() as WebGLBuffer;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.meshBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    this.ownsInstances = shared == null;
    this.instanceBuffer =
      shared?.instanceBuffer ?? (gl.createBuffer() as WebGLBuffer);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
    attributes.forEach((attribute) => {
      gl.enableVertexAttribArray(attribute.location);
      gl.vertexAttribPointer(
        attribute.location,
        attribute.size,
        attribute.type,
        attribute.type === gl.UNSIGNED_BYTE,
        stride,
        attribute.offset,
      );
      gl.vertexAttribDivisor(attribute.location, 1);
    });
    gl.bindVertexArray(null);
  }

  /**
   * Replaces the rows. The buffer on the GPU is only reallocated when the data has outgrown it.
   */
  upload(data: ArrayBuffer, byteLength: number) {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
    if (byteLength > this.capacity) {
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      this.capacity = data.byteLength;
    } else {
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Uint8Array(data, 0, byteLength));
    }
  }

  /**
   * Draws `count` copies, starting from row `first`. WebGL cannot start instanced drawing part way through a buffer,
   * so the attributes are pointed at the first row wanted instead.
   */
  draw(first: number, count: number) {
    if (count <= 0) {
      return;
    }
    const { gl } = this;
    gl.bindVertexArray(this.vao);
    if (first !== this.first) {
      this.first = first;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
      this.attributes.forEach((attribute) => {
        gl.vertexAttribPointer(
          attribute.location,
          attribute.size,
          attribute.type,
          attribute.type === gl.UNSIGNED_BYTE,
          this.stride,
          attribute.offset + first * this.stride,
        );
      });
    }
    gl.drawArraysInstanced(this.mode, 0, this.vertexCount, count);
  }

  destroy() {
    const { gl } = this;
    gl.deleteVertexArray(this.vao);
    gl.deleteBuffer(this.meshBuffer);
    if (this.ownsInstances) {
      gl.deleteBuffer(this.instanceBuffer);
    }
  }
}
