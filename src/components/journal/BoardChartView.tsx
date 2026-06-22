import React from 'react';
import { getBoardChartKind } from '../../journal/boardChart';
import type {
  BoardChartCandle,
  BoardChartPieSegment,
  BoardEdgeDragOffsetPayload,
  BoardXYChart,
  BoardXYChartSeries,
} from '../../journal/journalTypes';
import { BoardCandleChartView } from './BoardCandleChartView';
import { BoardChartShellViewportRef, BoardChartShellZoomRef } from './BoardChartShell';
import { BoardPieChartView } from './BoardPieChartView';
import { BoardXYChartView } from './BoardXYChartView';

type Props = {
  chart: BoardXYChart;
  colors: {
    text: string;
    muted: string;
    border: string;
    card: string;
  };
  holdTraceColor: string;
  onMove: (id: string, x: number, y: number) => void;
  /** Реальные координаты объекта на доске, если chart.x/y локально обнулены контейнером. */
  dragOriginX?: number;
  dragOriginY?: number;
  onDragActive: (active: boolean) => void;
  onOpenActions: (chart: BoardXYChart) => void;
  onSeriesChange: (id: string, series: BoardXYChartSeries[]) => void;
  holdDurationMs?: number;
  boardZoomRef?: React.RefObject<BoardChartShellZoomRef | null>;
  boardViewportRef?: React.MutableRefObject<BoardChartShellViewportRef | null>;
  onCandlesChange?: (id: string, candles: BoardChartCandle[]) => void;
  onPieSegmentsChange?: (id: string, segments: BoardChartPieSegment[]) => void;
  pinAnimation?: 'in' | 'out' | null;
  onPinAnimationFinished?: () => void;
  hasEventReminder?: boolean;
  isDragHighlighted?: boolean;
  /** Облегчённая доска: слабее обводка при перетаскивании. */
  boardSimplified?: boolean;
  linkActive?: boolean;
  isLinkSource?: boolean;
  onLinkTap?: () => void;
  onBoardDragOffsetChange?: (payload: BoardEdgeDragOffsetPayload) => void;
  isMergeHoverTarget?: boolean;
  isMergeDragSource?: boolean;
};

export function BoardChartView(props: Props) {
  const {
    onCandlesChange,
    onPieSegmentsChange,
    pinAnimation,
    onPinAnimationFinished,
    hasEventReminder,
    linkActive = false,
    isLinkSource = false,
    onLinkTap,
    onBoardDragOffsetChange,
    boardSimplified,
    isMergeHoverTarget,
    isMergeDragSource,
    ...rest
  } = props;
  const pinExtra = {
    pinAnimation,
    onPinAnimationFinished,
    hasEventReminder,
    linkActive,
    isLinkSource,
    onLinkTap,
    onBoardDragOffsetChange,
    boardSimplified,
    isMergeHoverTarget,
    isMergeDragSource,
  };
  const k = getBoardChartKind(props.chart);
  if (k === 'candle') {
    return (
      <BoardCandleChartView
        {...rest}
        {...pinExtra}
        onCandlesChange={onCandlesChange ?? (() => {})}
      />
    );
  }
  if (k === 'pie') {
    return (
      <BoardPieChartView
        {...rest}
        {...pinExtra}
        onPieSegmentsChange={onPieSegmentsChange ?? (() => {})}
      />
    );
  }
  return <BoardXYChartView {...rest} {...pinExtra} />;
}
