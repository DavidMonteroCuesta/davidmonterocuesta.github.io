package com.forge.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class StepsMathTest {
    @Test public void firstReadingOnlySetsTheBaseline() { assertEquals(0, StepsMath.delta(-1, 3, 12000, 3)); }
    @Test public void sameBootCreditsTheDifference() { assertEquals(250, StepsMath.delta(1000, 3, 1250, 3)); }
    @Test public void rebootCreditsStepsSinceBoot() { assertEquals(80, StepsMath.delta(1000, 3, 80, 4)); }
    @Test public void rebootIsDetectedEvenIfTheNewValueIsHigher() { assertEquals(1500, StepsMath.delta(1000, 3, 1500, 4)); }
    @Test public void lateBatchedReadingIsIgnored() {
        assertTrue(StepsMath.stale(1000, 3, 990, 3));
        assertEquals(0, StepsMath.delta(1000, 3, 990, 3));
        assertFalse(StepsMath.stale(1000, 3, 10, 4));
    }
}
