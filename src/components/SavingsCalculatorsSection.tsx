import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  canOpenProgram,
  maxRateInProgram,
  programsForCurrency,
  resolveAnnualRateForProgram,
} from '../constants/savingsPrograms';
import { useTheme } from '../context/ThemeContext';
import { depositFutureValueDailyCompound, monthsToApproxDays, piggySavingsVariants } from '../utils/savingsCalculator';
import { formatMoney } from '../utils/format';

const TERM_MONTHS = [1, 3, 6, 12, 18, 24, 36, 48, 60] as const;

type Props = {
  onOpenDepositFromCalculator: (input: { currency: 'RUB' | 'USD'; programId: string; principal: number }) => void;
  onOpenPiggyFromCalculator: (input: {
    currency: 'RUB' | 'USD';
    goalTarget: number;
    monthlyAutoAmount: number;
  }) => void;
};

export function SavingsCalculatorsSection({ onOpenDepositFromCalculator, onOpenPiggyFromCalculator }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        block: {
          marginTop: 18,
          backgroundColor: colors.card,
          borderRadius: 12,
          padding: 14,
          borderWidth: 1,
          borderColor: colors.border,
        },
        h: { color: colors.text, fontSize: 17, fontWeight: '800' },
        sub: { color: colors.muted, fontSize: 12, marginTop: 6, lineHeight: 17 },
        label: { color: colors.muted, marginTop: 12, fontSize: 12 },
        input: {
          marginTop: 6,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: 10,
          padding: 10,
          color: colors.text,
          backgroundColor: colors.bg,
        },
        row: { flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' },
        chip: {
          paddingHorizontal: 12,
          paddingVertical: 8,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: colors.border,
        },
        chipOn: { borderColor: colors.blue, backgroundColor: colors.bg },
        chipText: { color: colors.muted, fontWeight: '700', fontSize: 12 },
        chipTextOn: { color: colors.text },
        result: {
          marginTop: 12,
          padding: 12,
          borderRadius: 10,
          backgroundColor: colors.bg,
          borderWidth: 1,
          borderColor: colors.border,
        },
        resultLine: { color: colors.text, fontSize: 14, lineHeight: 20 },
        resultMuted: { color: colors.muted, fontSize: 12, marginTop: 6 },
        variantRow: { marginTop: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.border },
        variantLabel: { color: colors.muted, fontSize: 11 },
        variantVal: { color: colors.text, fontWeight: '700', marginTop: 2 },
        actionBtn: {
          marginTop: 12,
          paddingVertical: 12,
          borderRadius: 10,
          alignItems: 'center',
          backgroundColor: colors.blue,
        },
        actionBtnDisabled: { opacity: 0.45 },
        actionBtnText: { color: '#fff', fontWeight: '800' },
      }),
    [colors]
  );

  const [depCcy, setDepCcy] = useState<'RUB' | 'USD'>('RUB');
  const [depProgramId, setDepProgramId] = useState('rub_nc_standard');
  const [depSum, setDepSum] = useState('100000');
  const [depMonths, setDepMonths] = useState(12);
  const [rateOverride, setRateOverride] = useState('');

  const [pigGoal, setPigGoal] = useState('300000');
  const [pigMonths, setPigMonths] = useState(12);
  const [pigCcy, setPigCcy] = useState<'RUB' | 'USD'>('RUB');

  const depPrograms = useMemo(() => programsForCurrency(depCcy), [depCcy]);
  React.useEffect(() => {
    const list = programsForCurrency(depCcy);
    if (list.length && !list.some((p) => p.id === depProgramId)) {
      setDepProgramId(list[0].id);
    }
  }, [depCcy, depProgramId]);

  const depPrincipal = parseFloat(depSum.replace(',', '.'));
  const overrideN = parseFloat(rateOverride.replace(',', '.'));
  const effectiveRate = useMemo(() => {
    if (Number.isFinite(overrideN) && overrideN > 0) return overrideN;
    if (Number.isFinite(depPrincipal) && depPrincipal > 0) {
      return resolveAnnualRateForProgram(depProgramId, depPrincipal);
    }
    return 0;
  }, [overrideN, depPrincipal, depProgramId]);

  const depDays = monthsToApproxDays(depMonths);
  const depFv =
    Number.isFinite(depPrincipal) && depPrincipal > 0 && effectiveRate >= 0
      ? depositFutureValueDailyCompound(depPrincipal, effectiveRate, depDays)
      : 0;
  const depInterest = Math.max(0, depFv - (Number.isFinite(depPrincipal) ? depPrincipal : 0));

  const pigGoalN = parseFloat(pigGoal.replace(',', '.'));
  const variants = useMemo(
    () => piggySavingsVariants(Number.isFinite(pigGoalN) ? pigGoalN : 0, pigMonths),
    [pigGoalN, pigMonths]
  );

  const gate = Number.isFinite(depPrincipal) && depPrincipal > 0 ? canOpenProgram(depProgramId, depPrincipal) : null;
  const canOpenDeposit = !!gate?.ok;
  const canOpenPiggy = Number.isFinite(pigGoalN) && pigGoalN > 0 && variants.monthly > 0;

  return (
    <View>
      <View style={styles.block}>
        <Text style={styles.h}>Калькулятор накопительного счёта</Text>
        <Text style={styles.sub}>
          Расчёт по модели ежедневной капитализации: итог = сумма × (1 + ставка/365)^дни. Ставка по программе берётся
          по ступеням от введённой суммы (как при открытии счёта). Можно задать ставку вручную.
        </Text>
        <Text style={styles.label}>Валюта</Text>
        <View style={styles.row}>
          <Pressable style={[styles.chip, depCcy === 'RUB' && styles.chipOn]} onPress={() => setDepCcy('RUB')}>
            <Text style={[styles.chipText, depCcy === 'RUB' && styles.chipTextOn]}>₽</Text>
          </Pressable>
          <Pressable style={[styles.chip, depCcy === 'USD' && styles.chipOn]} onPress={() => setDepCcy('USD')}>
            <Text style={[styles.chipText, depCcy === 'USD' && styles.chipTextOn]}>$</Text>
          </Pressable>
        </View>
        <Text style={styles.label}>Программа</Text>
        {depPrograms.map((p) => (
          <Pressable
            key={p.id}
            style={[styles.chip, { marginTop: 6, alignSelf: 'stretch' }, depProgramId === p.id && styles.chipOn]}
            onPress={() => setDepProgramId(p.id)}
          >
            <Text style={[styles.chipText, depProgramId === p.id && styles.chipTextOn]}>
              {p.name} · до {maxRateInProgram(p)}% годовых
            </Text>
          </Pressable>
        ))}
        <Text style={styles.label}>Сумма на счёте</Text>
        <TextInput
          style={styles.input}
          keyboardType="decimal-pad"
          value={depSum}
          onChangeText={setDepSum}
          placeholderTextColor={colors.muted}
        />
        <Text style={styles.label}>Срок (месяцев)</Text>
        <View style={styles.row}>
          {TERM_MONTHS.map((m) => (
            <Pressable key={m} style={[styles.chip, depMonths === m && styles.chipOn]} onPress={() => setDepMonths(m)}>
              <Text style={[styles.chipText, depMonths === m && styles.chipTextOn]}>{m}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.label}>Ставка вручную % годовых (необязательно)</Text>
        <TextInput
          style={styles.input}
          keyboardType="decimal-pad"
          value={rateOverride}
          onChangeText={setRateOverride}
          placeholder="Оставьте пустым — из программы"
          placeholderTextColor={colors.muted}
        />
        {gate && !gate.ok ? (
          <Text style={[styles.resultMuted, { color: colors.red }]}>{gate.reason}</Text>
        ) : null}
        <View style={styles.result}>
          <Text style={styles.resultLine}>
            Эффективная ставка: ~{effectiveRate.toFixed(2)}% годовых · {depDays} дн.
          </Text>
          <Text style={styles.resultLine}>
            Итоговая сумма: {formatMoney(depFv, depCcy)}
          </Text>
          <Text style={styles.resultLine}>Начислено процентов: {formatMoney(depInterest, depCcy)}</Text>
          <Text style={styles.resultMuted}>Расчёт ориентировочный, без налогов и комиссий.</Text>
        </View>
        <Pressable
          style={[styles.actionBtn, !canOpenDeposit && styles.actionBtnDisabled]}
          disabled={!canOpenDeposit}
          onPress={() => {
            if (!canOpenDeposit) return;
            onOpenDepositFromCalculator({
              currency: depCcy,
              programId: depProgramId,
              principal: depPrincipal,
            });
          }}
        >
          <Text style={styles.actionBtnText}>Открыть счёт по этим настройкам</Text>
        </Pressable>
      </View>

      <View style={[styles.block, { marginTop: 14 }]}>
        <Text style={styles.h}>Калькулятор копилки</Text>
        <Text style={styles.sub}>
          Без процентов: сколько откладывать, чтобы к сроку накопить цель. Показаны варианты: раз в неделю, раз в две
          недели, раз в месяц, два раза в месяц.
        </Text>
        <Text style={styles.label}>Валюта отображения</Text>
        <View style={styles.row}>
          <Pressable style={[styles.chip, pigCcy === 'RUB' && styles.chipOn]} onPress={() => setPigCcy('RUB')}>
            <Text style={[styles.chipText, pigCcy === 'RUB' && styles.chipTextOn]}>₽</Text>
          </Pressable>
          <Pressable style={[styles.chip, pigCcy === 'USD' && styles.chipOn]} onPress={() => setPigCcy('USD')}>
            <Text style={[styles.chipText, pigCcy === 'USD' && styles.chipTextOn]}>$</Text>
          </Pressable>
        </View>
        <Text style={styles.label}>Цель накопить</Text>
        <TextInput
          style={styles.input}
          keyboardType="decimal-pad"
          value={pigGoal}
          onChangeText={setPigGoal}
          placeholderTextColor={colors.muted}
        />
        <Text style={styles.label}>Срок</Text>
        <View style={styles.row}>
          {TERM_MONTHS.map((m) => (
            <Pressable key={m} style={[styles.chip, pigMonths === m && styles.chipOn]} onPress={() => setPigMonths(m)}>
              <Text style={[styles.chipText, pigMonths === m && styles.chipTextOn]}>{m} мес.</Text>
            </Pressable>
          ))}
        </View>
        <View style={{ marginTop: 10 }}>
          <View style={styles.variantRow}>
            <Text style={styles.variantLabel}>Раз в неделю</Text>
            <Text style={styles.variantVal}>{formatMoney(variants.weekly, pigCcy)}</Text>
          </View>
          <View style={styles.variantRow}>
            <Text style={styles.variantLabel}>Раз в две недели</Text>
            <Text style={styles.variantVal}>{formatMoney(variants.biweekly, pigCcy)}</Text>
          </View>
          <View style={styles.variantRow}>
            <Text style={styles.variantLabel}>Раз в месяц</Text>
            <Text style={styles.variantVal}>{formatMoney(variants.monthly, pigCcy)}</Text>
          </View>
          <View style={[styles.variantRow, { borderBottomWidth: 0 }]}>
            <Text style={styles.variantLabel}>Два раза в месяц</Text>
            <Text style={styles.variantVal}>{formatMoney(variants.twiceMonthly, pigCcy)}</Text>
          </View>
        </View>
        <Pressable
          style={[styles.actionBtn, !canOpenPiggy && styles.actionBtnDisabled]}
          disabled={!canOpenPiggy}
          onPress={() => {
            if (!canOpenPiggy) return;
            onOpenPiggyFromCalculator({
              currency: pigCcy,
              goalTarget: pigGoalN,
              monthlyAutoAmount: variants.monthly,
            });
          }}
        >
          <Text style={styles.actionBtnText}>Открыть копилку по этим настройкам</Text>
        </Pressable>
      </View>
    </View>
  );
}
