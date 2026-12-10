// Render the original Caption Club theme with a GeneralUser GS SoundFont.
// Usage: swift scripts/render-theme.swift GeneralUser-GS.sf2 theme.wav
import AVFoundation

let rate = 44_100.0
let secondsPerBeat = 60.0 / 116
let loopBeats = 128.0
let soundFont = URL(fileURLWithPath: CommandLine.arguments[1])
let output = URL(fileURLWithPath: CommandLine.arguments[2])
let engine = AVAudioEngine()
let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 2)!
struct Part {
    let program: UInt8
    let volume: Float
    let pan: Float
}
let parts = [
    Part(program: 33, volume: 0.72, pan: 0),     // fingered bass
    Part(program: 27, volume: 0.44, pan: -0.47), // clean guitar
    Part(program: 4, volume: 0.64, pan: 0.28),   // electric piano
    Part(program: 61, volume: 0.23, pan: 0.08),  // brass section
    Part(program: 11, volume: 0.31, pan: -0.22), // vibraphone
    Part(program: 0, volume: 0.83, pan: 0)      // drum kit
]
let samplers = try parts.enumerated().map { index, part in
    let sampler = AVAudioUnitSampler()
    engine.attach(sampler)
    engine.connect(sampler, to: engine.mainMixerNode, format: format)
    try sampler.loadSoundBankInstrument(at: soundFont, program: part.program,
      bankMSB: index == 5 ? UInt8(kAUSampler_DefaultPercussionBankMSB) : UInt8(kAUSampler_DefaultMelodicBankMSB),
      bankLSB: UInt8(kAUSampler_DefaultBankLSB))
    sampler.volume = part.volume
    sampler.pan = part.pan
    return sampler
}
struct Event {
    let beat: Double
    let part: Int
    let key: UInt8
    let velocity: UInt8
}
var events: [Event] = []
func note(_ part: Int, _ key: Int, _ beat: Double, _ length: Double, _ velocity: Int) {
    events.append(Event(beat: beat, part: part, key: UInt8(key), velocity: UInt8(velocity)))
    events.append(Event(beat: beat + length, part: part, key: UInt8(key), velocity: 0))
}
let progression = [
    (40, [55, 59, 62, 66]), (35, [55, 57, 62, 66]),
    (36, [55, 59, 62, 64]), (33, [55, 59, 60, 64]),
    (40, [55, 59, 62, 66]), (38, [54, 57, 62, 64]),
    (36, [55, 59, 62, 64]), (35, [57, 60, 63, 66])
]
let bridge = [
    (33, [55, 59, 60, 64]), (38, [54, 57, 60, 64]),
    (43, [55, 59, 62, 66]), (40, [55, 59, 62, 66]),
    (33, [55, 59, 60, 64]), (36, [55, 59, 62, 64]),
    (42, [57, 60, 64, 66]), (35, [57, 60, 63, 66])
]
let hook: [[(Double, Int, Double)]] = [
    [(0.52, 71, 0.28), (0.95, 74, 0.24), (1.50, 76, 0.63), (2.52, 74, 0.21), (2.98, 71, 0.36), (3.56, 67, 0.27)],
    [(0.26, 69, 0.34), (0.96, 71, 0.30), (1.50, 74, 0.70), (2.56, 69, 0.30), (3.22, 66, 0.46)],
    [(0.52, 67, 0.25), (0.98, 71, 0.23), (1.50, 74, 0.42), (2.02, 76, 0.44), (2.74, 79, 0.48)],
    [(0.00, 76, 0.47), (0.75, 72, 0.41), (1.55, 71, 0.47), (2.61, 67, 0.40), (3.50, 69, 0.31)],
    [(0.52, 71, 0.28), (0.95, 74, 0.24), (1.50, 76, 0.61), (2.52, 79, 0.26), (2.97, 81, 0.35), (3.51, 79, 0.33)],
    [(0.20, 78, 0.34), (0.95, 76, 0.30), (1.48, 74, 0.75), (2.57, 69, 0.24), (3.22, 66, 0.52)],
    [(0.01, 67, 0.27), (0.52, 72, 0.31), (0.97, 76, 0.30), (1.52, 79, 0.32), (2.17, 76, 0.31), (2.73, 74, 0.45)],
    [(0.03, 71, 0.28), (0.57, 69, 0.27), (1.05, 66, 0.62), (2.48, 63, 0.22), (3.09, 66, 0.32), (3.60, 71, 0.25)]
]
for bar in 0..<32 {
    let start = Double(bar * 4)
    let section = bar / 8
    let phrase = bar % 8
    let (root, chord) = (section == 2 ? bridge : progression)[phrase]
    let nextRoot = (section == 2 && phrase != 7 ? bridge : progression)[(phrase + 1) % 8].0
    for (offset, key, length, velocity) in [
        (0.0, root, 0.47, 96), (0.78, root + 12, 0.16, 74),
        (1.5, root + 7, 0.30, 85), (2.0, root, 0.38, 93),
        (2.77, root + 12, 0.14, 76), (3.23, root + 7, 0.20, 83),
        (3.70, nextRoot - 1, 0.18, 77)
    ] { note(0, key, start + offset, length, velocity) }
    for (strum, beat) in [0.52, 1.52, 2.32, 2.78, 3.52].enumerated() {
        for (string, pitch) in chord.enumerated() {
            note(1, pitch, start + beat + Double(string) * 0.011, strum == 2 ? 0.11 : 0.18,
                 (strum == 1 || strum == 4 ? 79 : 61) - string * 4)
        }
    }
    for hit in 0..<8 {
        let beat = Double(hit) * 0.5 + (hit % 2 == 0 ? 0 : 0.036)
        let open = hit == 7 && phrase % 2 == 1
        note(5, open ? 46 : 42, start + beat, 0.085, [58, 39, 67, 46, 55, 45, 69, 46][hit])
    }
    for beat in phrase % 2 == 0 ? [0.0, 1.48, 2.0, 2.79] : [0.0, 0.73, 1.52, 2.26, 3.56] {
        note(5, 36, start + beat, 0.12, beat == 0 ? 107 : 89)
    }
    note(5, 38, start + 1.014, 0.13, 96)
    note(5, 40, start + 3.013, 0.13, 101)
    note(5, 38, start + 2.71, 0.055, 35)
    if phrase == 7 {
        for (i, drum) in [50, 47, 45].enumerated() { note(5, drum, start + 3.26 + Double(i) * 0.22, 0.1, 74 + i * 6) }
    }
    if phrase == 0 { note(5, 49, start + 0.02, 0.24, section == 3 ? 86 : 65) }
    if section == 2 {
        for (i, pitch) in chord.enumerated() {
            note(2, pitch, start + Double(i) * 0.034, 0.84, 75 - i * 5)
            note(2, pitch + 12, start + 2.52 + Double(i) * 0.046, 0.29, 64 - i * 6)
        }
        for (beat, key, length) in hook[7 - phrase].dropLast(2) {
            note(4, key, start + beat + 0.08, length, 81)
        }
    } else {
        for (i, hit) in hook[phrase].enumerated() {
            let (beat, key, length) = hit
            note(2, key, start + beat, length, i % 3 == 0 ? 94 : 80)
            if section == 3 && i % 2 == 0 { note(4, key + 12, start + beat + 0.012, length * 0.76, 74) }
        }
        if section > 0 && (phrase == 2 || phrase == 5 || phrase == 7) {
            let accent = phrase == 5 ? 2.05 : 3.30
            for pitch in chord.dropFirst().dropLast() {
                note(3, pitch, start + accent, 0.26, 65)
            }
        }
    }
}

let frames = Int((loopBeats * secondsPerBeat * rate).rounded())
let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 512)!
try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 512)
try engine.start()
engine.mainMixerNode.outputVolume = 0.99
do {
let file = try AVAudioFile(forWriting: output, settings: format.settings)
let ordered = events.sorted { $0.beat < $1.beat }
for cycle in 0..<2 {
    let origin = Int(engine.manualRenderingSampleTime)
    var index = 0
    while Int(engine.manualRenderingSampleTime) - origin < frames {
        let frame = Int(engine.manualRenderingSampleTime) - origin
        while index < ordered.count && Int(ordered[index].beat * secondsPerBeat * rate) <= frame {
            let event = ordered[index]
            if event.velocity == 0 { samplers[event.part].stopNote(event.key, onChannel: 0) }
            else { samplers[event.part].startNote(event.key, withVelocity: event.velocity, onChannel: 0) }
            index += 1
        }
        let next = index < ordered.count ? Int(ordered[index].beat * secondsPerBeat * rate) : frames
        let count = min(frames - frame, next - frame, 512)
        guard count > 0 else { break }
        let outcome = try engine.renderOffline(AVAudioFrameCount(count), to: buffer)
        guard outcome == .success else { fatalError("SoundFont rendering failed: \(outcome)") }
        if cycle == 1 { try file.write(from: buffer) }
    }
}

}
