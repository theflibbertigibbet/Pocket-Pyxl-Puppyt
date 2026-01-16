
import React, { useState, useEffect, useRef, ChangeEvent } from 'react';

// --- Icons ---
const UndoIcon = () => ( <svg width="24" height="24" viewBox="0 0 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M10 18L5 13M5 13L10 8M5 13H16C18.7614 13 21 15.2386 21 18V20" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg> );
const RedoIcon = () => ( <svg width="24" height="24" viewBox="0 0 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M14 18L19 13M19 13L14 8M19 13H8C5.23858 13 3 15.2386 3 18V20" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg> );
const PlayIcon = () => ( <svg width="24" height="24" viewBox="0 0 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M8 5V19L19 12L8 5Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg> );
const PauseIcon = () => ( <svg width="24" height="24" viewBox="0 0 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M6 19H10V5H6V19ZM14 5V19H18V5H14Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg> );
const AddIcon = () => ( <svg width="24" height="24" viewBox="0 0 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 5V19M5 12H19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg> );
const DeleteIcon = () => ( <svg width="24" height="24" viewBox="0 0 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M4 7H20M10 11V17M14 11V17M5 7L6 19C6 20.1046 6.89543 21 8 21H16C17.1046 21 18 20.1046 18 19L19 7M9 7V4C9 3.44772 9.44772 3 10 3H14C14.5523 3 15 3.44772 15 4V7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg> );
const FileIcon = () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M4 4h10l6 6v10a2 2 0 01-2 2H4a2 2 0 01-2-2V6a2 2 0 012-2z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><path d="M14 4v6h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>;
const FeatherIcon = () => ( <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M4 12C4 12 4 11.2317 4.5 10.5C5.5 9 7 7 11 7C15 7 18 10 20 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><path d="M4 16C4 16 4 15.2317 4.5 14.5C5.5 13 7 11 11 11C15 11 18 14 20 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><path d="M4 20C4 20 4 19.2317 4.5 18.5C5.5 17 7 15 11 15C15 15 18 18 20 20" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><path d="M11 7V21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg> );
const AnchorIcon = () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 22V8M9 5H15M12 8A5 5 0 007 8A5 5 0 0012 8A5 5 0 0017 8A5 5 0 0012 8Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>;
const SaveIcon = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><path d="M17 21v-8H7v8M7 3v5h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>;
const LoadIcon = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4m14-7l-5 5-5-5m5 9V3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>;
const ExportIcon = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4m14-7l-5-5-5 5m5 1V15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>;
const WindIcon = () => ( <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M9.5 4.5C5.5 4.5 4 8 4 12C4 16 5.5 19.5 9.5 19.5C13.5 19.5 15 16 15 12C15 8 13.5 4.5 9.5 4.5ZM9.5 4.5C14.5 4.5 16.5 8.5 20 10.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><path d="M4 8.5C7.5 7.5 12 7.5 15 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><path d="M4 15.5C7.5 16.5 12 16.5 15 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg> );
const TPoseIcon = () => ( <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 6C13.1046 6 14 5.10457 14 4C14 2.89543 13.1046 2 12 2C10.8954 2 10 2.89543 10 4C10 5.10457 10.8954 6 12 6Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><path d="M12 8V16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><path d="M6 10H18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><path d="M12 16L9 22" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><path d="M12 16L15 22" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>);

interface DropdownProps {
  label: React.ReactNode;
  children?: React.ReactNode;
}

function Dropdown({ label, children }: DropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className="relative" ref={dropdownRef}>
      <button onClick={() => setIsOpen(o => !o)} className="p-2 rounded-md transition-colors text-gray-300 hover:bg-gray-800 hover:text-white flex items-center gap-2">
        {label}
      </button>
      {isOpen && (
        <div 
            onClick={() => setIsOpen(false)}
            className="absolute left-full top-0 ml-2 w-56 bg-black rounded-lg shadow-lg z-20 border border-gray-700 text-sm font-sans"
        >
          {children}
        </div>
      )}
    </div>
  );
}


interface ControlPanelProps {
    onUndo: () => void;
    onRedo: () => void;
    canUndo: boolean;
    canRedo: boolean;
    onToggleGravityMode: () => void;
    isGravityModeEnabled: boolean;
    onToggleInertia: () => void;
    isInertiaEnabled: boolean;
    isAnchorModeEnabled: boolean;
    onToggleAnchorMode: () => void;
    keyframesCount: number;
    currentFrame: number;
    onSelectFrame: (index: number) => void;
    onAddFrame: () => void;
    onDeleteFrame: () => void;
    isPlaying: boolean;
    onTogglePlay: () => void;
    onSave: () => void;
    onLoad: () => void;
    onExport: () => void;
    isBrokenRigActive: boolean;
    onResetToTPose: () => void;
}

export function ControlPanel(props: ControlPanelProps) {
    const { onUndo, onRedo, canUndo, canRedo, onToggleGravityMode, isGravityModeEnabled, onToggleInertia, isInertiaEnabled, isAnchorModeEnabled, onToggleAnchorMode, keyframesCount, currentFrame, onSelectFrame, onAddFrame, onDeleteFrame, isPlaying, onTogglePlay, onSave, onLoad, onExport, isBrokenRigActive, onResetToTPose } = props;
    const buttonClass = "p-2 rounded-md transition-colors text-gray-300 hover:bg-gray-800 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-not-allowed";
    const activeClass = "text-pink-500";
    const dropdownButtonClass = "w-full text-left p-2 hover:bg-gray-800 rounded-md flex items-center gap-3 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-transparent";
    const isInteractionDisabled = isGravityModeEnabled || isInertiaEnabled;

    const getStatusText = () => {
        if (isBrokenRigActive) return 'BROKEN RIG';
        if (isGravityModeEnabled) return 'Gravity';
        if (isInertiaEnabled) return 'Inertia';
        return `F: ${currentFrame + 1} / ${keyframesCount}`;
    };

    return (
        <div className="w-64 h-full bg-black text-gray-300 p-4 flex flex-col gap-4 font-mono border-r border-gray-800 shadow-2xl overflow-y-auto">
            
            {/* Top Group */}
            <div className="flex flex-col items-center gap-2">
                <div className="flex items-center gap-2">
                    <Dropdown label={<FileIcon />}>
                        <div className="p-2 flex flex-col gap-1">
                            <button onClick={onSave} disabled={isInteractionDisabled} className={dropdownButtonClass}><SaveIcon /> Save Project</button>
                            <button onClick={onLoad} disabled={isInteractionDisabled} className={dropdownButtonClass}><LoadIcon /> Load Project</button>
                            <button onClick={onExport} className={dropdownButtonClass}><ExportIcon /> Export PNG</button>
                        </div>
                    </Dropdown>
                    <button onClick={onUndo} disabled={!canUndo || isInteractionDisabled} className={buttonClass} title="Undo" aria-label="Undo"><UndoIcon /></button>
                    <button onClick={onRedo} disabled={!canRedo || isInteractionDisabled} className={buttonClass} title="Redo" aria-label="Redo"><RedoIcon /></button>
                    <button onClick={onResetToTPose} disabled={isInteractionDisabled} className={buttonClass} title="Reset to T-Pose (T)" aria-label="Reset to T-Pose"><TPoseIcon /></button>
                </div>
            </div>
            
            <div className="h-px w-full bg-gray-700"></div>

            {/* Center Group */}
            <div className="flex-1 flex flex-col items-center gap-4 w-full justify-center">
                 <button onClick={onTogglePlay} disabled={isInteractionDisabled} className={`${buttonClass} ${isPlaying ? activeClass : ''}`} title={isPlaying ? "Pause" : "Play"}>
                    {isPlaying ? <PauseIcon /> : <PlayIcon />}
                </button>
                <div className="w-full px-2">
                    <input 
                        type="range"
                        min={0}
                        max={Math.max(0, keyframesCount - 1)}
                        value={currentFrame}
                        onChange={(e: ChangeEvent<HTMLInputElement>) => onSelectFrame(parseInt(e.target.value, 10))}
                        disabled={isInteractionDisabled}
                        className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-pink-500"
                    />
                </div>
                 <div className="text-gray-300 text-sm tabular-nums bg-gray-800 rounded-md px-3 py-1 w-full text-center">
                    {getStatusText()}
                </div>
                 <div className="flex items-center gap-2">
                    <button onClick={onAddFrame} disabled={isInteractionDisabled} className={buttonClass} title="Add Keyframe">
                        <AddIcon />
                    </button>
                    <button onClick={onDeleteFrame} disabled={keyframesCount <= 1 || isInteractionDisabled} className={buttonClass} title="Delete Keyframe">
                        <DeleteIcon />
                    </button>
                 </div>
            </div>
            
            <div className="h-px w-full bg-gray-700"></div>
            
            {/* Bottom Group */}
             <div className="flex flex-col items-center gap-4 text-xs text-center">
                <div className="flex items-center gap-4">
                    <div className="flex flex-col items-center gap-1 w-16">
                        <button 
                            onClick={onToggleInertia} 
                            disabled={isGravityModeEnabled}
                            className={`${buttonClass} ${isInertiaEnabled ? 'text-pink-500 animate-pulse-pink' : ''}`}
                            title="Inertia"
                        >
                            <WindIcon />
                        </button>
                        <span className="text-gray-400">Inertia (I)</span>
                    </div>
                    <div className="flex flex-col items-center gap-1 w-16">
                        <button 
                            onClick={onToggleGravityMode} 
                            disabled={isInertiaEnabled}
                            className={`${buttonClass} ${isGravityModeEnabled ? 'text-pink-500 animate-pulse-pink' : ''}`}
                            title="Gravity Mode"
                        >
                            <FeatherIcon />
                        </button>
                        <span className="text-gray-400">Gravity (Opt)</span>
                    </div>
                     <div className="flex flex-col items-center gap-1 w-16">
                        <button 
                            onClick={onToggleAnchorMode} 
                            disabled={isInteractionDisabled}
                            className={`${buttonClass} ${isAnchorModeEnabled ? activeClass : ''}`}
                            title="Anchor Mode"
                        >
                            <AnchorIcon />
                        </button>
                        <span className="text-gray-400">Anchor (Cmd)</span>
                    </div>
                </div>
                <div className="text-gray-400 pt-2">Hold SHIFT for Ragdoll</div>
            </div>

        </div>
    );
}
