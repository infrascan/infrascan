/**
 * Everything is drawn with instancing: one small mesh per kind of shape, and one row of a buffer per node or edge.
 * Shapes are antialiased in the fragment shader from their distance to the edge, so the canvas needs no multisampling.
 * Colours are premultiplied by their alpha throughout.
 */

const VIEW = /* glsl */ `
uniform vec4 uView;
uniform float uPixel;

vec4 project(vec2 world) {
  return vec4((world.x - uView.x) * uView.z, (uView.y - world.y) * uView.w, 0.0, 1.0);
}

vec4 premultiply(vec4 color) {
  return vec4(color.rgb * color.a, color.a);
}
`;

/**
 * Nodes and boxes: a rounded rectangle with a border, an optional icon from a texture, and a glow when highlighted.
 */
export const RECT_VERTEX = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aQuad;
layout(location = 1) in vec2 aCenter;
layout(location = 2) in vec2 aHalf;
layout(location = 3) in vec4 aParams;
layout(location = 4) in vec4 aUV;
layout(location = 5) in vec4 aFill;
layout(location = 6) in vec4 aBorder;
${VIEW}
uniform float uGlow;
uniform float uSmallest;
out vec2 vLocal;
out vec2 vHalf;
out vec4 vParams;
out vec4 vUV;
out vec4 vFill;
out vec4 vBorder;

void main() {
  // Nodes are never drawn smaller than a dot, so a graph seen from far away still shows where its nodes are.
  vec2 halfSize = max(aHalf, vec2(uSmallest / uPixel));
  float margin = (1.5 + (aParams.w >= 2.0 ? uGlow : 0.0)) / uPixel;
  vLocal = aQuad * (halfSize + margin);
  vHalf = halfSize;
  vParams = aParams;
  vUV = aUV;
  vFill = premultiply(aFill);
  vBorder = premultiply(aBorder);
  gl_Position = project(aCenter + vLocal);
}
`;

export const RECT_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uTexture;
uniform float uPixel;
uniform float uGlow;
uniform float uDim;
uniform vec4 uAccent;
in vec2 vLocal;
in vec2 vHalf;
in vec4 vParams;
in vec4 vUV;
in vec4 vFill;
in vec4 vBorder;
out vec4 outColor;

float roundedBox(vec2 point, vec2 halfSize, float radius) {
  vec2 q = abs(point) - halfSize + radius;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}

void main() {
  float state = vParams.w;
  float radius = min(vParams.x, min(vHalf.x, vHalf.y));
  float distance = roundedBox(vLocal, vHalf, radius) * uPixel;
  float cover = clamp(0.5 - distance, 0.0, 1.0);

  vec4 color = vFill;
  float iconScale = max(vParams.z, 0.001);
  vec2 at = vLocal / (vHalf * iconScale) * 0.5 + 0.5;
  vec4 icon = texture(uTexture, mix(vUV.xy, vUV.zw, clamp(at, 0.0, 1.0)));
  float inside = step(0.002, vParams.z)
    * step(0.0, at.x) * step(at.x, 1.0) * step(0.0, at.y) * step(at.y, 1.0);
  icon *= inside;
  color = icon + color * (1.0 - icon.a);

  bool lit = state >= 2.0;
  // The border thins as the shape shrinks, so a small node is not all border.
  float borderWidth = min(vParams.y * (lit ? 1.75 : 1.0), min(vHalf.x, vHalf.y) * uPixel * 0.3);
  vec4 border = lit ? uAccent : vBorder;
  float inner = clamp(0.5 - (distance + borderWidth), 0.0, 1.0);
  color = mix(border, color, borderWidth > 0.0 ? inner : 1.0);

  vec4 result = color * cover;
  if (lit) {
    float glow = exp(-max(distance, 0.0) / (uGlow * 0.3)) * (state >= 3.0 ? 0.6 : 0.35);
    result += uAccent * glow * (1.0 - cover);
  }
  if (state == 1.0) {
    result *= uDim;
  }
  outColor = result;
}
`;

const EDGE_INPUTS = /* glsl */ `
layout(location = 1) in vec2 aFrom;
layout(location = 2) in vec2 aTo;
layout(location = 3) in vec2 aShape;
layout(location = 4) in vec4 aColor;
layout(location = 5) in float aState;
${VIEW}
uniform float uWidthScale;
uniform float uArrow;
uniform float uDim;
uniform vec4 uAccent;

vec2 controlPoint() {
  vec2 delta = aTo - aFrom;
  return (aFrom + aTo) * 0.5 + vec2(-delta.y, delta.x) * aShape.x;
}

vec2 endDirection(vec2 control) {
  vec2 direction = aTo - control;
  float size = length(direction);
  return size > 0.0 ? direction / size : vec2(1.0, 0.0);
}

float arrowLength() {
  float wanted = uArrow * (aState >= 2.0 ? 1.35 : 1.0) / uPixel;
  return min(wanted, distance(aFrom, aTo) * 0.45);
}

vec4 edgeColor() {
  vec4 color = aState >= 2.0 ? uAccent : premultiply(aColor);
  return aState == 1.0 ? color * uDim : color;
}
`;

/**
 * Edges: a curve from one node to another, drawn as a strip of triangles that follows a quadratic Bézier. The curve
 * is worked out here on the GPU, so an edge costs one row of the buffer however smooth it is drawn.
 */
export const EDGE_VERTEX = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aStrip;
${EDGE_INPUTS}
out float vSide;
out float vHalfWidth;
out vec4 vColor;

void main() {
  vec2 control = controlPoint();
  vec2 end = aTo - endDirection(control) * arrowLength() * 0.85;
  float t = aStrip.x;
  vec2 a = mix(aFrom, control, t);
  vec2 b = mix(control, end, t);
  vec2 along = b - a;
  float size = length(along);
  vec2 tangent = size > 0.0 ? along / size : vec2(1.0, 0.0);

  float width = aShape.y * uWidthScale * (aState >= 2.0 ? 1.8 : 1.0);
  float drawn = max(width, 1.0);
  float reach = drawn * 0.5 + 1.0;
  vec2 world = mix(a, b, t) + vec2(-tangent.y, tangent.x) * aStrip.y * reach / uPixel;

  vSide = aStrip.y * reach;
  vHalfWidth = drawn * 0.5;
  // A line thinner than a pixel is drawn a pixel wide and fainter, which holds up better than a broken hairline.
  vColor = edgeColor() * min(width, 1.0);
  gl_Position = project(world);
}
`;

export const EDGE_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in float vSide;
in float vHalfWidth;
in vec4 vColor;
out vec4 outColor;

void main() {
  outColor = vColor * clamp(vHalfWidth + 0.5 - abs(vSide), 0.0, 1.0);
}
`;

/**
 * Arrowheads: a triangle at the end of each edge, pointing along the end of its curve.
 */
export const ARROW_VERTEX = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aQuad;
${EDGE_INPUTS}
out vec2 vAt;
out float vHalfWidth;
out vec4 vColor;

void main() {
  vec2 direction = endDirection(controlPoint());
  float size = arrowLength();
  float halfWidth = size * 0.42;
  float margin = 1.0 / uPixel;
  vec2 across = vec2(-direction.y, direction.x);
  vec2 world = aTo
    - direction * (1.0 - aQuad.x) * size
    + across * aQuad.y * (halfWidth + margin);
  vAt = vec2(aQuad.x, aQuad.y * (halfWidth + margin) / max(halfWidth, 1e-6));
  vHalfWidth = halfWidth * uPixel;
  vColor = edgeColor();
  gl_Position = project(world);
}
`;

export const ARROW_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec2 vAt;
in float vHalfWidth;
in vec4 vColor;
out vec4 outColor;

void main() {
  float inside = ((1.0 - vAt.x) - abs(vAt.y)) * vHalfWidth * 0.9;
  outColor = vColor * clamp(inside + 0.5, 0.0, 1.0);
}
`;

/**
 * The dots behind the graph. They are worked out per pixel from the camera, so they cost the same at any zoom, and
 * step to a wider spacing as the view zooms out instead of merging into a grey wash.
 */
export const GRID_VERTEX = /* glsl */ `#version 300 es
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const GRID_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform vec2 uCenter;
uniform float uPixel;
uniform float uDotSize;
uniform vec4 uColor;
out vec4 outColor;

void main() {
  vec2 offset = (gl_FragCoord.xy - 0.5 * uResolution) / uPixel;
  vec2 world = uCenter + vec2(offset.x, -offset.y);
  float spacing = 40.0 * exp2(max(0.0, ceil(log2(18.0 * uDotSize / (40.0 * uPixel)))));
  vec2 nearest = abs(fract(world / spacing + 0.5) - 0.5) * spacing * uPixel;
  float alpha = clamp(uDotSize - length(nearest) + 0.5, 0.0, 1.0);
  outColor = vec4(uColor.rgb * uColor.a, uColor.a) * alpha;
}
`;
