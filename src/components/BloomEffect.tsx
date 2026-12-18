import {
  EffectComposer,
  ToneMapping,
  Vignette,
  wrapEffect,
} from "@react-three/postprocessing";
import { useLayoutEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import { type EffectComposer as Composer, BlendFunction, BloomEffect as PostprocessingBloom } from "postprocessing";

class ParkingBloomEffect extends PostprocessingBloom {
  constructor(options: ConstructorParameters<typeof PostprocessingBloom>[0]) {
    super(options);
    // 在亮部提取时滤掉无效像素，避免模糊把它扩散成方块。
    this.luminanceMaterial.fragmentShader = this.luminanceMaterial.fragmentShader.replace(
      "float l=luminance(texel.rgb);",
      `if (any(isnan(texel)) || any(isinf(texel))) {
        gl_FragColor = vec4(0.0);
        return;
      }
      float l=luminance(texel.rgb);`,
    );
  }
}

const ParkingBloom = wrapEffect(ParkingBloomEffect, { blendFunction: BlendFunction.ADD });

export function BloomEffect() {
  const composer = useRef<Composer>(null);
  const dpr = useThree(state => state.viewport.dpr);
  const { width, height } = useThree(state => state.size);
  // The wrapper handles CSS resizes only. Match the HDR targets on DPR changes too.
  useLayoutEffect(() => { composer.current?.setSize(width, height, false); }, [width, height, dpr]);
  return (
    <EffectComposer ref={composer} multisampling={4}>
      <ParkingBloom intensity={0.75} mipmapBlur luminanceThreshold={7} />
      <ToneMapping />
      <Vignette offset={.32} darkness={.41} />
    </EffectComposer>
  );
}
