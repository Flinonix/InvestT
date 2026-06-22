import React, { useMemo, useState } from 'react';
import { LayoutChangeEvent, View } from 'react-native';
import Svg, { Line, Polygon, Polyline } from 'react-native-svg';

type Level = { price: number; qty: number };

type Props = {
  bids: Level[];
  asks: Level[];
  bidColor: string;
  askColor: string;
  gridColor: string;
  height?: number;
};

function bidCumulative(bids: Level[]): { price: number; cum: number }[] {
  const sorted = [...bids].sort((a, b) => a.price - b.price);
  if (sorted.length === 0) return [];
  const n = sorted.length;
  const cum = new Array<number>(n);
  cum[n - 1] = sorted[n - 1]!.qty;
  for (let i = n - 2; i >= 0; i--) cum[i] = cum[i + 1]! + sorted[i]!.qty;
  return sorted.map((s, i) => ({ price: s.price, cum: cum[i]! }));
}

function askCumulative(asks: Level[]): { price: number; cum: number }[] {
  const sorted = [...asks].sort((a, b) => a.price - b.price);
  let c = 0;
  return sorted.map((s) => {
    c += s.qty;
    return { price: s.price, cum: c };
  });
}

export function OrderBookDepthChart({ bids, asks, bidColor, askColor, gridColor, height = 132 }: Props) {
  const [w, setW] = useState(320);

  const onLayout = (e: LayoutChangeEvent) => {
    const width = e.nativeEvent.layout.width;
    if (width > 0) setW(width);
  };

  const geom = useMemo(() => {
    const padL = 4;
    const padR = 4;
    const padT = 6;
    const padB = 4;
    const innerW = Math.max(1, w - padL - padR);
    const innerH = Math.max(1, height - padT - padB);
    const bottomY = padT + innerH;

    const b = bidCumulative(bids);
    const a = askCumulative(asks);
    if (b.length === 0 || a.length === 0) {
      return {
        bidFill: '',
        askFill: '',
        bidLine: '',
        askLine: '',
        midX: padL + innerW / 2,
        padT,
        bottomY,
      };
    }

    const bestBid = b[b.length - 1]!.price;
    const bestAsk = a[0]!.price;
    const mid = (bestBid + bestAsk) / 2;
    const pMin = Math.min(...b.map((x) => x.price), ...a.map((x) => x.price));
    const pMax = Math.max(...b.map((x) => x.price), ...a.map((x) => x.price));
    const span = pMax - pMin || 1;
    const px = (p: number) => padL + ((p - pMin) / span) * innerW;
    const midX = px(mid);
    const maxCum = Math.max(...b.map((x) => x.cum), ...a.map((x) => x.cum), 1);
    const py = (cum: number) => padT + innerH - (cum / maxCum) * innerH;

    const bidTop: string[] = [];
    for (const pt of b) {
      bidTop.push(`${px(pt.price).toFixed(2)},${py(pt.cum).toFixed(2)}`);
    }
    const bidLine = bidTop.join(' ');
    const xBidLeft = px(b[0]!.price);
    const bidFillPts = [`${xBidLeft.toFixed(2)},${bottomY}`, ...bidTop, `${midX.toFixed(2)},${bottomY}`];

    const askTop: string[] = [];
    for (const pt of a) {
      askTop.push(`${px(pt.price).toFixed(2)},${py(pt.cum).toFixed(2)}`);
    }
    const askLine = askTop.join(' ');
    const xAskRight = px(a[a.length - 1]!.price);
    const askFillPts = [`${midX.toFixed(2)},${bottomY}`, ...askTop, `${xAskRight.toFixed(2)},${bottomY}`];

    return {
      bidFill: bidFillPts.join(' '),
      askFill: askFillPts.join(' '),
      bidLine,
      askLine,
      midX,
      padT,
      bottomY,
    };
  }, [bids, asks, w, height]);

  return (
    <View onLayout={onLayout} style={{ width: '100%', height }}>
      <Svg width={w} height={height}>
        <Line
          x1={geom.midX}
          y1={geom.padT}
          x2={geom.midX}
          y2={geom.bottomY}
          stroke={gridColor}
          strokeWidth={1}
          opacity={0.45}
        />
        {geom.bidFill ? <Polygon points={geom.bidFill} fill={bidColor} opacity={0.32} /> : null}
        {geom.askFill ? <Polygon points={geom.askFill} fill={askColor} opacity={0.32} /> : null}
        {geom.bidLine ? (
          <Polyline points={geom.bidLine} fill="none" stroke={bidColor} strokeWidth={1.5} opacity={0.95} />
        ) : null}
        {geom.askLine ? (
          <Polyline points={geom.askLine} fill="none" stroke={askColor} strokeWidth={1.5} opacity={0.95} />
        ) : null}
      </Svg>
    </View>
  );
}
