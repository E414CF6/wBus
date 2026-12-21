import {describe, expect, it} from "vitest";
import {UI_TEXT} from "@shared/config/locale";
import {formatCountdownText} from "./BusStopPopup";

describe("formatCountdownText", () => {
    it("shows arriving soon without seconds when remainingSecs <= 0", () => {
        expect(formatCountdownText(0)).toEqual({
            mainText: UI_TEXT.BUS_ITEM.ARRIVING_SOON,
            subText: undefined,
            isImminent: true,
        });
        expect(formatCountdownText(-5)).toEqual({
            mainText: UI_TEXT.BUS_ITEM.ARRIVING_SOON,
            subText: undefined,
            isImminent: true,
        });
    });

    it("shows arriving soon with seconds for 1..59s (no '0분 53초')", () => {
        expect(formatCountdownText(30)).toEqual({
            mainText: UI_TEXT.BUS_ITEM.ARRIVING_SOON,
            subText: UI_TEXT.TIME.SECONDS_FORMAT(30),
            isImminent: true,
        });
        expect(formatCountdownText(45)).toEqual({
            mainText: UI_TEXT.BUS_ITEM.ARRIVING_SOON,
            subText: UI_TEXT.TIME.SECONDS_FORMAT(45),
            isImminent: true,
        });
        expect(formatCountdownText(53)).toEqual({
            mainText: UI_TEXT.BUS_ITEM.ARRIVING_SOON,
            subText: UI_TEXT.TIME.SECONDS_FORMAT(53),
            isImminent: true,
        });
        expect(formatCountdownText(59)).toEqual({
            mainText: UI_TEXT.BUS_ITEM.ARRIVING_SOON,
            subText: UI_TEXT.TIME.SECONDS_FORMAT(59),
            isImminent: true,
        });
    });

    it("omits '0초' for exact minutes between 1 and 4 minutes", () => {
        expect(formatCountdownText(60)).toEqual({
            mainText: `1${UI_TEXT.TIME.MINUTE_SUFFIX}`,
            isImminent: true,
        });
        expect(formatCountdownText(120)).toEqual({
            mainText: `2${UI_TEXT.TIME.MINUTE_SUFFIX}`,
            isImminent: true,
        });
        expect(formatCountdownText(180)).toEqual({
            mainText: `3${UI_TEXT.TIME.MINUTE_SUFFIX}`,
            isImminent: false,
        });
        expect(formatCountdownText(240)).toEqual({
            mainText: `4${UI_TEXT.TIME.MINUTE_SUFFIX}`,
            isImminent: false,
        });
    });

    it("shows minutes and seconds when non-zero seconds for 1..4 minutes", () => {
        expect(formatCountdownText(75)).toEqual({
            mainText: UI_TEXT.TIME.MINUTES_SECONDS(1, 15),
            isImminent: true,
        });
        expect(formatCountdownText(299)).toEqual({
            mainText: UI_TEXT.TIME.MINUTES_SECONDS(4, 59),
            isImminent: false,
        });
    });

    it("omits subText when seconds === 0 for 5+ minutes", () => {
        expect(formatCountdownText(300)).toEqual({
            mainText: `5${UI_TEXT.TIME.MINUTE_SUFFIX}`,
            subText: undefined,
            isImminent: false,
        });
        expect(formatCountdownText(600)).toEqual({
            mainText: `10${UI_TEXT.TIME.MINUTE_SUFFIX}`,
            subText: undefined,
            isImminent: false,
        });
    });

    it("shows subText seconds when non-zero for 5+ minutes", () => {
        expect(formatCountdownText(312)).toEqual({
            mainText: `5${UI_TEXT.TIME.MINUTE_SUFFIX}`,
            subText: UI_TEXT.TIME.SECONDS_FORMAT(12),
            isImminent: false,
        });
    });
});
