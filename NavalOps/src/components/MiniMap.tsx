import React, { useState } from 'react';
import { Maximize2, Minimize2, Navigation } from 'lucide-react';
import { GameMode, Island, OilRig, ShipEntity } from '../game/types';
import { WORLD_SIZE } from '../game/physics';

interface MiniMapProps {
  player: ShipEntity;
  bots: ShipEntity[];
  oilRigs: OilRig[];
  islands: Island[];
  gameMode: GameMode;
}

export const MiniMap: React.FC<MiniMapProps> = ({
  player,
  bots,
  oilRigs,
  islands,
  gameMode,
}) => {
  const [isExpanded, setIsExpanded] = useState<boolean>(false);

  // Sector coordinates
  const sectorCols = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const colIdx = Math.min(7, Math.max(0, Math.floor((player.x / WORLD_SIZE) * 8)));
  const rowIdx = Math.min(8, Math.max(1, Math.floor((player.y / WORLD_SIZE) * 8) + 1));
  const sectorName = `${sectorCols[colIdx]}-${rowIdx}`;

  const mapSizePx = isExpanded ? 'w-56 h-56 sm:w-64 sm:h-64' : 'w-36 h-36 sm:w-44 sm:h-44';

  return (
    <div className="pointer-events-auto bg-slate-950/90 border border-slate-700/80 rounded-lg p-2.5 shadow-2xl flex flex-col items-center select-none font-mono">
      {/* Mini-map header */}
      <div className="flex items-center justify-between w-full mb-1.5 text-[10px] text-slate-400">
        <div className="flex items-center space-x-1.5 font-bold tracking-wider text-sky-400">
          <Navigation className="w-3 h-3 text-sky-400 animate-pulse" />
          <span>TACTICAL CHART [{sectorName}]</span>
        </div>
        <button
          type="button"
          onClick={() => setIsExpanded(!isExpanded)}
          className="p-1 hover:text-white rounded bg-slate-900 border border-slate-800 transition-colors cursor-pointer"
          title={isExpanded ? 'Collapse mini-map' : 'Expand mini-map'}
          aria-label={isExpanded ? 'Collapse mini-map' : 'Expand mini-map'}
        >
          {isExpanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
        </button>
      </div>

      {/* Surface Map Viewport */}
      <div className={`relative ${mapSizePx} bg-[#081b33] border border-sky-500/30 rounded overflow-hidden shadow-inner transition-all duration-200`}>
        {/* North & South Polar Region Ice Bands */}
        <div
          className="absolute inset-x-0 top-0 h-[16%] bg-sky-200/15 border-b border-sky-200/20 pointer-events-none flex items-start justify-end px-1 pt-0.5"
          title="North Pole Glacial Zone"
        >
          <span className="text-[7px] text-sky-200/60 font-bold tracking-wider">N-POLE</span>
        </div>
        <div
          className="absolute inset-x-0 bottom-0 h-[16%] bg-sky-200/15 border-t border-sky-200/20 pointer-events-none flex items-end justify-end px-1 pb-0.5"
          title="South Pole Antarctic Zone"
        >
          <span className="text-[7px] text-sky-200/60 font-bold tracking-wider">S-POLE</span>
        </div>

        {/* Ocean Grid coordinates */}
        <div className="absolute inset-0 grid grid-cols-4 grid-rows-4 pointer-events-none">
          {Array.from({ length: 16 }).map((_, idx) => (
            <div key={idx} className="border-r border-b border-sky-400/10" />
          ))}
        </div>

        {/* Archipelago Islands */}
        {islands.map(island => {
          const ix = (island.x / WORLD_SIZE) * 100;
          const iy = (island.y / WORLD_SIZE) * 100;
          const ir = Math.max(3, (island.radius / WORLD_SIZE) * 100 * 2);
          return (
            <div
              key={island.id}
              className={`absolute rounded-full -translate-x-1/2 -translate-y-1/2 ${
                island.type === 'arctic_berg' ? 'bg-sky-200/50' : 'bg-emerald-600/60'
              }`}
              style={{
                left: `${ix}%`,
                top: `${iy}%`,
                width: `${ir}%`,
                height: `${ir}%`,
              }}
            />
          );
        })}

        {/* Offshore Oil Rigs */}
        {oilRigs.map(rig => {
          const rx = (rig.x / WORLD_SIZE) * 100;
          const ry = (rig.y / WORLD_SIZE) * 100;
          let color = 'bg-amber-400';
          if (rig.controllerId) {
            color = rig.controllerId === player.id ? 'bg-sky-400' : 'bg-red-400';
          }
          return (
            <div
              key={rig.id}
              className={`absolute w-2 h-2 rounded-xs ${color} -translate-x-1/2 -translate-y-1/2 shadow-[0_0_4px_currentColor]`}
              style={{ left: `${rx}%`, top: `${ry}%` }}
              title={rig.name}
            />
          );
        })}

        {/* Bots / Fleet Contacts */}
        {bots.map(bot => {
          if (bot.sinkProgress && bot.sinkProgress > 0) return null;
          const bx = (bot.x / WORLD_SIZE) * 100;
          const by = (bot.y / WORLD_SIZE) * 100;

          let dotColor = 'bg-red-500';
          if (gameMode === 'team') {
            dotColor = bot.team === 'blue' ? 'bg-sky-400' : 'bg-rose-500';
          }

          return (
            <div
              key={bot.id}
              className={`absolute w-1.5 h-1.5 rounded-full ${dotColor} -translate-x-1/2 -translate-y-1/2 opacity-90`}
              style={{ left: `${bx}%`, top: `${by}%` }}
            />
          );
        })}

        {/* Player Position & Heading Beacon */}
        <div
          className="absolute -translate-x-1/2 -translate-y-1/2 z-20 flex items-center justify-center"
          style={{
            left: `${(player.x / WORLD_SIZE) * 100}%`,
            top: `${(player.y / WORLD_SIZE) * 100}%`,
          }}
        >
          {/* Pulsing ring */}
          <div className="absolute w-4 h-4 rounded-full bg-emerald-400/30 animate-ping" />
          {/* Heading directional pointer */}
          <div
            className="w-3 h-3 text-emerald-400 flex items-center justify-center"
            style={{ transform: `rotate(${player.heading + Math.PI / 2}rad)` }}
          >
            <div className="w-0 h-0 border-l-[3.5px] border-l-transparent border-r-[3.5px] border-r-transparent border-b-[8px] border-b-emerald-400" />
          </div>
        </div>
      </div>

      {/* Live coordinates and legend */}
      <div className="w-full mt-1.5 flex items-center justify-between text-[9px] text-slate-400 px-0.5">
        <span className="tabular-nums">
          X: {Math.round(player.x)} · Y: {Math.round(player.y)}
        </span>
        <div className="flex items-center space-x-2">
          <span className="flex items-center space-x-1 text-emerald-400 font-semibold">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" />
            <span>YOU</span>
          </span>
          {gameMode === 'team' ? (
            <>
              <span className="flex items-center space-x-1 text-sky-400">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-400 inline-block" />
                <span>BLU</span>
              </span>
              <span className="flex items-center space-x-1 text-rose-400">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 inline-block" />
                <span>RED</span>
              </span>
            </>
          ) : (
            <span className="flex items-center space-x-1 text-red-400">
              <span className="w-1.5 h-1.5 rounded-full bg-red-500 inline-block" />
              <span>FOE</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
