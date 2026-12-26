// Ground that is painted by a shader of its own and still catches the players' shadows.
import { type IUniform, type Material, ShadowMaterial } from "three";

/**
 * Three's own shadow-catching material with its last line changed, so that it reads the one shadow
 * map like everything else. `before` is what the shader needs, `body` writes the colour (`vAt` is the
 * place, `getShadowMask()` how much of the sun a shadow leaves), and `after` is done to the finished one.
 */
export function ground(name: string, uniforms: Record<string, IUniform>, before: string, body: string, after = ""): Material {
  const material = new ShadowMaterial({ transparent: false });
  material.name = name;
  // Three tells one changed material from another by the text of the change, and all of these are changed by the same lines.
  material.customProgramCacheKey = () => name;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace("void main() {", "varying vec3 vAt;\nvoid main() {\n\tvAt = ( modelMatrix * vec4( position, 1.0 ) ).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", `varying vec3 vAt;\n${before}\nvoid main() {`)
      .replace("gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );", body)
      .replace("#include <tonemapping_fragment>", `#include <tonemapping_fragment>\n${after}`);
  };
  return material;
}
