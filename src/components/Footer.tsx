export default function Footer() {
  return (
    <footer className="app-footer">
      Powered by{" "}
      <a href="https://github.com/dkaraush/tinyasr" target="_blank" rel="noreferrer">
        TinyASR
      </a>{" "}
      &amp;{" "}
      <a href="https://github.com/snakers4/silero-vad" target="_blank" rel="noreferrer">
        Silero VAD
      </a>{" "}
      — speech recognition runs 100% in your browser
    </footer>
  );
}
