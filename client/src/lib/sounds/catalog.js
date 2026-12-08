/**
 * Receitas dos efeitos sonoros. Nada de arquivos de áudio: cada som é uma sequência de notas
 * "de cristal" (sino suave) sintetizadas na hora pelo Web Audio, então não pesa no download.
 *
 * Notas em Hz, numa escala pentatônica de Mi maior (nunca soa "errado" junto da voz).
 */
const B4 = 493.88;
const E4 = 329.63;
const E5 = 659.25;
const F5S = 739.99;
const A5 = 880;
const B5 = 987.77;
const E6 = 1318.51;
const A4 = 440;
function notes(freqs, { gap, decay, gain, timbre }) {
    return freqs.map((freq, i) => ({ kind: "note", freq, at: i * gap, decay, gain, timbre }));
}
export const SOUNDS = {
    // Você entra: arpejo que sobe e brilha
    selfJoin: notes([E5, B5, E6], { gap: 0.09, decay: 0.9, gain: 0.5 }),
    // Você sai: o mesmo desenho, mas descendo e se apagando devagar
    selfLeave: notes([B5, F5S, E5], { gap: 0.11, decay: 1.0, gain: 0.45 }),
    // Outra pessoa entra / sai: duas notas, mais baixinhas
    peerJoin: notes([B5, E6], { gap: 0.08, decay: 0.5, gain: 0.26 }),
    peerLeave: notes([E6, A5], { gap: 0.08, decay: 0.5, gain: 0.24 }),
    // Microfone: "toc" curto, para baixo = mutou, para cima = desmutou
    micMute: notes([A5, E5], { gap: 0.07, decay: 0.28, gain: 0.4 }),
    micUnmute: notes([E5, A5], { gap: 0.07, decay: 0.28, gain: 0.4 }),
    // Ensurdecer: três notas mais graves e macias (diferente do mutar)
    deafen: notes([E5, B4, E4], { gap: 0.08, decay: 0.45, gain: 0.5, timbre: "soft" }),
    undeafen: notes([E4, B4, E5], { gap: 0.08, decay: 0.45, gain: 0.5, timbre: "soft" }),
    // Compartilhar tela: varrido + sino no fim (sobe ao iniciar, desce ao encerrar)
    shareStart: [
        { kind: "sweep", from: 520, to: 1560, at: 0, duration: 0.22, gain: 0.18 },
        { kind: "note", freq: E6, at: 0.2, decay: 0.7, gain: 0.42 },
    ],
    shareStop: [
        { kind: "sweep", from: 1560, to: 520, at: 0, duration: 0.22, gain: 0.18 },
        { kind: "note", freq: A4, at: 0.2, decay: 0.6, gain: 0.4, timbre: "soft" },
    ],
};
