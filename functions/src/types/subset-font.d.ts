declare module "subset-font" {
  /** HarfBuzz(hb-subset)로 text에 든 글자만 남긴 글꼴을 만든다. */
  export default function subsetFont(
    font: Buffer,
    text: string,
    options?: { targetFormat?: "sfnt" | "truetype" | "woff" | "woff2"; preserveNameIds?: number[] }
  ): Promise<Buffer>;
}
