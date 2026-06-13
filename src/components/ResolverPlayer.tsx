import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';

interface ResolverPlayerProps {
  /** Same-origin HLS master playlist path from the resolver, e.g. /resolver/hls?... */
  playlist: string;
  /** Called when the current stream dies unrecoverably — page fails over to the next source. */
  onFatal?: () => void;
  /** When true, the page is switching sources — show a switching overlay instead of the error. */
  switching?: boolean;
}

interface QualityLevel {
  height: number;
  bitrate: number;
  index: number;
  label: string;
}

const getQualityLabel = (height: number): string => {
  if (height >= 1080) return '1080p';
  if (height >= 720) return '720p';
  if (height >= 480) return '480p';
  if (height >= 360) return '360p';
  return `${height}p`;
};

/**
 * Cinematic HLS player for resolver-provided playlists. Adapted from
 * EnhancedPlayer (same hls.js config, quality menu, fullscreen, error recovery)
 * but keyed off a resolved playlist URL rather than channelId extraction.
 */
const ResolverPlayer: React.FC<ResolverPlayerProps> = ({ playlist, onFatal, switching }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const fatalCountRef = useRef(0);
  const onFatalRef = useRef(onFatal);
  onFatalRef.current = onFatal;

  const [isPlaying, setIsPlaying] = useState(false);
  const [fatalError, setFatalError] = useState(false);

  const [availableQualities, setAvailableQualities] = useState<QualityLevel[]>([]);
  const [currentQuality, setCurrentQuality] = useState<number>(-1);
  const [showQualityMenu, setShowQualityMenu] = useState(false);

  const [isFullscreen, setIsFullscreen] = useState(false);

  // Load saved quality preference (shared key with EnhancedPlayer)
  useEffect(() => {
    const saved = localStorage.getItem('preferredQuality');
    if (saved) setCurrentQuality(parseInt(saved));
  }, []);

  // Fullscreen change detection
  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  // Initialise HLS playback
  useEffect(() => {
    if (!playlist || !videoRef.current) return;
    const video = videoRef.current;
    setFatalError(false);
    setIsPlaying(false);
    fatalCountRef.current = 0;

    // Escalate to the page (source failover) if provided, else show the error.
    const escalate = () => {
      if (onFatalRef.current) onFatalRef.current();
      else setFatalError(true);
    };

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 90,
        maxBufferLength: 30,
        maxMaxBufferLength: 600,
      });

      hlsRef.current = hls;
      hls.loadSource(playlist);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        const levels = hls.levels.map((level, index) => ({
          height: level.height,
          bitrate: level.bitrate,
          index,
          label: getQualityLabel(level.height),
        }));
        setAvailableQualities(levels);

        if (currentQuality >= 0 && currentQuality < levels.length) {
          hls.currentLevel = currentQuality;
        }

        video.play().then(() => setIsPlaying(true)).catch(() => {});
      });

      hls.on(Hls.Events.ERROR, (_, data) => {
        if (!data.fatal) return;
        // Try to self-heal a couple of times; if the source keeps dying, escalate
        // so the page can fail over to the next-ranked source.
        fatalCountRef.current += 1;
        if (fatalCountRef.current > 2) {
          escalate();
          return;
        }
        switch (data.type) {
          case Hls.ErrorTypes.NETWORK_ERROR:
            hls.startLoad();
            break;
          case Hls.ErrorTypes.MEDIA_ERROR:
            hls.recoverMediaError();
            break;
          default:
            escalate();
            break;
        }
      });

      return () => hls.destroy();
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      // Native HLS (Safari / iOS)
      video.src = playlist;
      const onLoaded = () => video.play().then(() => setIsPlaying(true)).catch(() => {});
      const onError = () => setFatalError(true);
      video.addEventListener('loadedmetadata', onLoaded);
      video.addEventListener('error', onError);
      return () => {
        video.removeEventListener('loadedmetadata', onLoaded);
        video.removeEventListener('error', onError);
      };
    } else {
      setFatalError(true);
    }
  }, [playlist]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleQualityChange = (qualityIndex: number) => {
    if (!hlsRef.current) return;
    hlsRef.current.currentLevel = qualityIndex;
    localStorage.setItem('preferredQuality', qualityIndex.toString());
    setCurrentQuality(qualityIndex);
    setShowQualityMenu(false);
  };

  const toggleFullscreen = async () => {
    const container = videoRef.current?.parentElement;
    if (!container) return;
    try {
      if (!isFullscreen) {
        if (container.requestFullscreen) await container.requestFullscreen();
        else if ((container as any).webkitRequestFullscreen) await (container as any).webkitRequestFullscreen();
      } else {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if ((document as any).webkitExitFullscreen) await (document as any).webkitExitFullscreen();
      }
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="relative w-full h-full bg-black">
      {/* Buffering spinner until playback starts */}
      {!isPlaying && !fatalError && !switching && (
        <div className="absolute inset-0 flex items-center justify-center bg-black z-20 pointer-events-none">
          <div className="w-10 h-10 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
        </div>
      )}

      {/* Switching to another source */}
      {switching && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/95 z-30 gap-4">
          <div className="w-10 h-10 border-2 border-[#C49A3A] border-t-transparent rounded-full animate-spin" />
          <p className="text-[#F5EDE2]/80 text-sm tracking-wide">Switching source…</p>
        </div>
      )}

      {/* Fatal playback error */}
      {fatalError && !switching && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black z-20 px-6 text-center">
          <div className="w-14 h-14 rounded-2xl bg-red-500/10 flex items-center justify-center mb-4">
            <svg className="w-7 h-7 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <p className="text-white/80 mb-1">Playback interrupted</p>
          <p className="text-white/40 text-sm">The stream stopped responding. Try resolving again.</p>
        </div>
      )}

      {/* Glass control bar */}
      {isPlaying && (
        <div className="absolute bottom-4 left-4 right-4 z-30 flex items-center justify-between gap-2">
          {availableQualities.length > 1 && (
            <div className="relative">
              <button
                onClick={() => setShowQualityMenu(!showQualityMenu)}
                className="bg-black/60 hover:bg-black/80 backdrop-blur-md text-white px-3 py-1.5 rounded-lg flex items-center gap-2 text-sm transition-all ring-1 ring-white/10"
                aria-label="Select quality"
              >
                <span>{currentQuality === -1 ? 'Auto' : availableQualities[currentQuality]?.label || 'Quality'}</span>
              </button>

              {showQualityMenu && (
                <div className="absolute bottom-full mb-2 left-0 bg-black/90 backdrop-blur-md rounded-lg shadow-xl overflow-hidden min-w-[100px] ring-1 ring-white/10">
                  <button
                    onClick={() => handleQualityChange(-1)}
                    className={`w-full px-3 py-2 text-left text-sm hover:bg-red-500 transition-colors ${
                      currentQuality === -1 ? 'bg-red-500 text-white' : 'text-gray-200'
                    }`}
                  >
                    Auto
                  </button>
                  {availableQualities.map((quality) => (
                    <button
                      key={quality.index}
                      onClick={() => handleQualityChange(quality.index)}
                      className={`w-full px-3 py-2 text-left text-sm hover:bg-red-500 transition-colors ${
                        currentQuality === quality.index ? 'bg-red-500 text-white' : 'text-gray-200'
                      }`}
                    >
                      {quality.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <button
            onClick={toggleFullscreen}
            className="bg-black/60 hover:bg-black/80 backdrop-blur-md text-white p-2 rounded-lg transition-all ml-auto ring-1 ring-white/10"
            aria-label="Toggle fullscreen"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              {isFullscreen ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 9V4.5M9 9H4.5M9 9L3.75 3.75M9 15v4.5M9 15H4.5M9 15l-5.25 5.25M15 9h4.5M15 9V4.5M15 9l5.25-5.25M15 15h4.5M15 15v4.5m0-4.5l5.25 5.25" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
              )}
            </svg>
          </button>
        </div>
      )}

      <video
        ref={videoRef}
        className="w-full h-full bg-black"
        controls
        playsInline
        autoPlay
        controlsList="nodownload"
      />
    </div>
  );
};

export default ResolverPlayer;
