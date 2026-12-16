function compile(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader {
  const shader = gl.createShader(type) as WebGLShader;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader failed to compile: ${log}`);
  }
  return shader;
}

/**
 * A compiled shader program and the locations of its uniforms.
 */
export class Program {
  readonly handle: WebGLProgram;

  private gl: WebGL2RenderingContext;

  private uniforms = new Map<string, WebGLUniformLocation | null>();

  constructor(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
    this.gl = gl;
    const program = gl.createProgram() as WebGLProgram;
    const vertexShader = compile(gl, gl.VERTEX_SHADER, vertex);
    const fragmentShader = compile(gl, gl.FRAGMENT_SHADER, fragment);
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(`Shader program failed to link: ${log}`);
    }
    this.handle = program;
  }

  use() {
    this.gl.useProgram(this.handle);
  }

  private location(name: string): WebGLUniformLocation | null {
    let location = this.uniforms.get(name);
    if (location === undefined) {
      location = this.gl.getUniformLocation(this.handle, name);
      this.uniforms.set(name, location);
    }
    return location;
  }

  set1f(name: string, value: number) {
    this.gl.uniform1f(this.location(name), value);
  }

  set1i(name: string, value: number) {
    this.gl.uniform1i(this.location(name), value);
  }

  set2f(name: string, a: number, b: number) {
    this.gl.uniform2f(this.location(name), a, b);
  }

  set4f(name: string, a: number, b: number, c: number, d: number) {
    this.gl.uniform4f(this.location(name), a, b, c, d);
  }

  destroy() {
    this.gl.deleteProgram(this.handle);
  }
}
