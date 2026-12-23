// Local acceptance only. A millimetre-calibrated NIfTI-1 phantom with two
// disconnected reference objects, never a patient study or an external PACS.
export function syntheticVolume(series = '薄层轴位') {
    const width = 96, height = 96, depth = series === '骨窗重建' ? 24 : 48
    const offset = 352
    const bytes = new Uint8Array(offset + width * height * depth * 2)
    const view = new DataView(bytes.buffer)
    view.setInt32(0, 348, true)
    ;[3, width, height, depth, 1, 1, 1, 1].forEach((n,i) => view.setInt16(40 + 2*i, n, true))
    view.setInt16(70, 4, true) // signed int16
    view.setInt16(72, 16, true)
    view.setFloat32(76, 1, true)
    view.setFloat32(108, offset, true)
    view.setFloat32(112, 1, true)
    view.setUint8(123, 2) // mm
    bytes.set(new TextEncoder().encode('CliniVol synthetic CT phantom'), 148)
    view.setInt16(254, 1, true) // sform_code
    const spacing = [1, 1, 48/depth]
    spacing.forEach((s,i) => {
        view.setFloat32(80 + 4*i, s, true)
        view.setFloat32(280 + 20*i, s, true)
    })
    bytes.set([110, 43, 49, 0], 344)
    let at = offset
    for (let k=0; k<depth; k++) {
        const z = ((k+.5)*spacing[2]-24)/22
        for (let y=0; y<height; y++) for (let x=0; x<width; x++) {
            const r = ((x-48)/37)**2 + ((y-48)/41)**2 + z*z
            let hu = r >= 1 ? -1000 : r > .81 ? 850 : 40
            if (Math.abs(z)<.48 && (Math.abs(x-48)-12)**2 + (y-46)**2 < 49) hu=550
            view.setInt16(at, hu, true)
            at += 2
        }
    }
    return bytes
}
