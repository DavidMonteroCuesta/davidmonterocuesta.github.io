export function sound(rank:number){
  try{
    const audio=new AudioContext()
    if(audio.state!=='running'){void audio.close();return}
    const oscillator=audio.createOscillator()
    const gain=audio.createGain()
    oscillator.type=rank>=31?'triangle':'sine'
    oscillator.frequency.setValueAtTime(264+12*rank,audio.currentTime)
    oscillator.frequency.exponentialRampToValueAtTime(550+18*rank,audio.currentTime+.28)
    gain.gain.setValueAtTime(.06,audio.currentTime)
    gain.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.34)
    oscillator.connect(gain);gain.connect(audio.destination)
    oscillator.onended=()=>void audio.close()
    oscillator.start();oscillator.stop(audio.currentTime+.36)
  }catch{/* Unsupported audio must not block a celebration. */}
}
