

import React, { useState, useRef, ChangeEvent, useEffect, useCallback } from 'react';
import { Canvas, type CanvasHandle } from './view/Canvas';
import { ControlPanel } from './view/ControlPanel';
import type { PoseData, Point } from './core/types';
import { 
  T_POSE,
} from './core/kinematics';
import { useHistory } from './hooks/useHistory';
import { usePlayback } from './hooks/usePlayback';
import { usePhysics } from './hooks/usePhysics';
import { useArmInertia } from './hooks/useArmInertia';

// The state managed by useHistory will now be the entire timeline structure.
interface TimelineState {
  keyframes: PoseData[];
  currentFrame: number;
}

// --- Local Storage Persistence ---
const SESSION_STORAGE_KEY = 'pyxl-puppet-session';

const getInitialState = (): TimelineState => {
  try {
    const savedStateJSON = localStorage.getItem(SESSION_STORAGE_KEY);
    if (savedStateJSON) {
      const savedState = JSON.parse(savedStateJSON) as TimelineState;
      // Basic validation
      if (savedState && Array.isArray(savedState.keyframes) && typeof savedState.currentFrame === 'number') {
        // More robust validation: ensure at least one keyframe exists
        if (savedState.keyframes.length > 0) {
          return savedState;
        }
      }
    }
  } catch (error) {
    console.error("Could not load state from localStorage", error);
    // On error, clear the potentially corrupted item
    localStorage.removeItem(SESSION_STORAGE_KEY);
  }

  // Fallback to default state
  return {
    keyframes: [T_POSE],
    currentFrame: 0,
  };
};

const ragdollPhysicsOptions = { friction: 0.98, gravity: { x: 0, y: 15000 } };
const BROKEN_RIG_FRAME_INDEX = 7; // Easter Egg on Frame 8 (index 7)

export function App() {
  const { 
    state: timelineState, 
    setState: setTimelineState, 
    undo, 
    redo, 
    canUndo, 
    canRedo 
  } = useHistory<TimelineState>(getInitialState());

  // Effect to save state to localStorage whenever it changes
  useEffect(() => {
    try {
      const dataStr = JSON.stringify(timelineState);
      localStorage.setItem(SESSION_STORAGE_KEY, dataStr);
    } catch (error) {
      console.error("Failed to save session to localStorage:", error);
    }
  }, [timelineState]);

  const [selectedPartKey, setSelectedPartKey] = useState<string | null>(null);
  const [showSplash, setShowSplash] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false); // Playback state
  const [isGravityModeEnabled, setIsGravityModeEnabled] = useState(false); // The user's INTENT to use gravity
  const [isAnchorModeEnabled, setIsAnchorModeEnabled] = useState(false); // Anchored foot mode
  const [isInertiaEnabled, setIsInertiaEnabled] = useState(false); // Inertia state
  const [isRagdollActive, setIsRagdollActive] = useState(false); // Ragdoll state
  
  // State for controlling the actual physics simulation
  const [isPhysicsActive, setIsPhysicsActive] = useState(false); 
  const [pinnedParticle, setPinnedParticle] = useState<{ id: string; pos: Point } | null>(null);
  
  // A temporary state to hold the "target" pose during an interactive drag in inertia mode.
  const [dragTargetPose, setDragTargetPose] = useState<PoseData | null>(null);

  const canvasRef = useRef<CanvasHandle>(null);
  const animationFileInputRef = useRef<HTMLInputElement>(null);
  
  const handleToggleGravityMode = useCallback(() => {
    setIsGravityModeEnabled(p => {
        if (!p) setIsInertiaEnabled(false); // Turn on gravity, turn off inertia
        return !p;
    });
  }, []);

  const handleToggleInertia = useCallback(() => {
      setIsInertiaEnabled(p => {
          if (!p) setIsGravityModeEnabled(false); // Turn on inertia, turn off gravity
          return !p;
      });
  }, []);

  const handleToggleAnchorMode = useCallback(() => {
      setIsAnchorModeEnabled(p => !p);
  }, []);
  
  const handlePoseCommit = useCallback((newPose: PoseData) => {
    // A commit signifies the end of a drag, so clear the live drag target.
    setDragTargetPose(null);
    setTimelineState(currentTimeline => {
      const newKeyframes = [...currentTimeline.keyframes];
      newKeyframes[currentTimeline.currentFrame] = newPose;
      return { ...currentTimeline, keyframes: newKeyframes };
    });
  }, [setTimelineState]);

  const handleResetToTPose = useCallback(() => {
    handlePoseCommit(T_POSE);
  }, [handlePoseCommit]);

  // Effect for Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.key === 'Shift') {
        setIsRagdollActive(true);
      }
      
      if (e.key === 'Alt') {
          e.preventDefault();
          handleToggleGravityMode();
      }
      if (e.key === 'Meta' || e.key === 'Control') { // Cmd on Mac, Ctrl on Win
          e.preventDefault();
          handleToggleAnchorMode();
      }
      if (e.key.toLowerCase() === 'i') {
          e.preventDefault();
          handleToggleInertia();
      }
       if (e.key.toLowerCase() === 't') {
          e.preventDefault();
          handleResetToTPose();
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') {
        setIsRagdollActive(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [handleToggleGravityMode, handleToggleAnchorMode, handleToggleInertia, handleResetToTPose]);

  const currentPose = timelineState.keyframes[timelineState.currentFrame];


  const handleSelectPart = (key: string) => {
    setSelectedPartKey(key);
  };

  // --- Timeline Handlers ---
  const handleSelectFrame = (index: number) => {
    setIsGravityModeEnabled(false);
    setIsPlaying(false);
    setTimelineState({ ...timelineState, currentFrame: index });
  };

  const handleAddFrame = () => {
    setIsGravityModeEnabled(false);
    setIsPlaying(false);
    const newKeyframes = [...timelineState.keyframes];
    newKeyframes.splice(timelineState.currentFrame + 1, 0, timelineState.keyframes[timelineState.currentFrame]);
    setTimelineState({
      keyframes: newKeyframes,
      currentFrame: timelineState.currentFrame + 1
    });
  };
  
  const handleDeleteFrame = () => {
    if (timelineState.keyframes.length <= 1) return;
    setIsGravityModeEnabled(false);
    setIsPlaying(false);
    const newKeyframes = [...timelineState.keyframes];
    newKeyframes.splice(timelineState.currentFrame, 1);
    const newCurrentFrame = Math.min(timelineState.currentFrame, newKeyframes.length - 1);
    setTimelineState({
      keyframes: newKeyframes,
      currentFrame: newCurrentFrame
    });
  };

  const handleTogglePlay = () => {
    if (isGravityModeEnabled) setIsGravityModeEnabled(false);
    if (timelineState.keyframes.length > 1) {
      setIsPlaying(p => !p);
    }
  };

  // --- Save/Load/Export Handlers ---
  const handleSave = () => {
    try {
      const dataStr = JSON.stringify(timelineState, null, 2);
      const dataBlob = new Blob([dataStr], { type: "application/json" });
      const url = URL.createObjectURL(dataBlob);
      const link = document.createElement('a');
      link.download = 'pyxl-puppet-animation.json';
      link.href = url;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Failed to save animation:", error);
      alert("Could not save the animation file.");
    }
  };
  
  const handleExport = () => {
    canvasRef.current?.exportAsPng();
  };

  const handleLoadClick = () => {
    animationFileInputRef.current?.click();
  };

  const handleFileLoad = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = e.target?.result;
        if (typeof text !== 'string') throw new Error("File content is not text");
        const loadedState = JSON.parse(text) as TimelineState;
        
        // Basic validation to ensure the file is in the correct format
        if (loadedState && Array.isArray(loadedState.keyframes) && typeof loadedState.currentFrame === 'number') {
          setIsPlaying(false);
          setIsGravityModeEnabled(false);
          setTimelineState(loadedState, true); // Use a new method to replace history
        } else {
          alert("Invalid file format.");
        }
      } catch (error) {
        console.error("Failed to load or parse file:", error);
        alert("Failed to load file. It may be corrupted or in the wrong format.");
      }
    };
    reader.readAsText(file);
    event.target.value = ''; // Reset input to allow loading the same file again
  };
  
  // --- Physics Drag Handlers ---
  const handleStartGravityDrag = useCallback(() => {
    setIsPhysicsActive(true);
  }, []);

  const handleUpdateGravityPin = useCallback((pin: { id: string; pos: Point } | null) => {
    setPinnedParticle(pin);
  }, []);
  
  const handleStopGravityDrag = useCallback((finalPose: PoseData) => {
    setIsPhysicsActive(false);
    setPinnedParticle(null);
    handlePoseCommit(finalPose);
  }, [handlePoseCommit]);
  
  const handlePoseUpdateWhileDragging = useCallback((pose: PoseData) => {
    setDragTargetPose(pose);
  }, []);

  // --- Pose Computation ---
  const isBrokenRigActive = timelineState.currentFrame === BROKEN_RIG_FRAME_INDEX;

  const animatedPose = usePlayback({
    keyframes: timelineState.keyframes,
    isPlaying,
    startFrame: timelineState.currentFrame
  });
    
  const poseToShow = isPlaying ? animatedPose : currentPose;
  const inertiaTarget = dragTargetPose || poseToShow;

  const { pose: inertialPose } = useArmInertia({
    targetPose: inertiaTarget,
    isEnabled: isInertiaEnabled,
  });
  
  const { pose: physicalPose } = usePhysics({
    targetPose: inertialPose,
    isEnabled: isPhysicsActive || isRagdollActive,
    physicsOptions: isRagdollActive ? ragdollPhysicsOptions : null,
    pinnedParticle,
  });

  const isPhysicsRunning = isPhysicsActive || isRagdollActive;
  const poseForCanvas = isPhysicsRunning ? physicalPose : inertialPose;
  const isInteractionDisabled = isRagdollActive; // Inertia mode no longer disables interaction

  return (
    <div 
      className={`flex h-screen w-screen bg-[#F4F1DE] overflow-hidden font-sans select-none flex-row`}
      onMouseDown={() => { if (showSplash) setShowSplash(false); }}
    >
      <ControlPanel 
        onUndo={undo} 
        onRedo={redo} 
        canUndo={canUndo} 
        canRedo={canRedo}
        onToggleGravityMode={handleToggleGravityMode}
        isGravityModeEnabled={isGravityModeEnabled}
        onToggleInertia={handleToggleInertia}
        isInertiaEnabled={isInertiaEnabled}
        isAnchorModeEnabled={isAnchorModeEnabled}
        onToggleAnchorMode={handleToggleAnchorMode}
        keyframesCount={timelineState.keyframes.length}
        currentFrame={timelineState.currentFrame}
        onSelectFrame={handleSelectFrame}
        onAddFrame={handleAddFrame}
        onDeleteFrame={handleDeleteFrame}
        isPlaying={isPlaying}
        onTogglePlay={handleTogglePlay}
        onSave={handleSave}
        onLoad={handleLoadClick}
        onExport={handleExport}
        isBrokenRigActive={isBrokenRigActive}
        onResetToTPose={handleResetToTPose}
      />

      <div className="flex-1 relative min-h-0 py-4 pr-4">
        <div className="relative w-full h-full">
            {showSplash && (
              <div className="absolute inset-0 flex items-end justify-center pb-4 pointer-events-none z-10">
                <h1 className="text-7xl text-[#1C2A24] select-none font-medieval">
                  Pyxl.Puppyt
                </h1>
              </div>
            )}

            <Canvas 
              ref={canvasRef}
              pose={poseForCanvas} 
              onPoseCommit={handlePoseCommit} 
              selectedPartKey={selectedPartKey}
              onSelectPart={handleSelectPart}
              onDeselect={() => setSelectedPartKey(null)}
              isInteractionDisabled={isInteractionDisabled}
              isAnchorModeEnabled={isAnchorModeEnabled}
              isGravityModeEnabled={isGravityModeEnabled}
              onStartGravityDrag={handleStartGravityDrag}
              onUpdateGravityPin={handleUpdateGravityPin}
              onStopGravityDrag={handleStopGravityDrag}
              onPoseUpdateWhileDragging={handlePoseUpdateWhileDragging}
              isBrokenRigActive={isBrokenRigActive}
              // The following props are no longer needed under the minimalist design
              isSymmetryLocked={false} 
              referenceImage={null}
              displayMode={'backdrop'}
              blendMode={'solid'}
              traceMode={false}
              skin={'ink'}
              pendingTokens={0}
              setTotalTokens={() => {}}
              setPendingTokens={() => {}}
            />
        </div>
      </div>


      <input 
        type="file" 
        ref={animationFileInputRef} 
        onChange={handleFileLoad} 
        accept="application/json"
        className="hidden"
      />
    </div>
  );
}