"""Synthetic CT geometry only. Run with the imaging Python environment."""
from pathlib import Path
import sys
import unittest

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'server' / 'imaging'))
from mask_selection import exclude_scan_support


def scan():
    # Off-centre cradle with narrow side rails and a rounded bottom.
    image = np.full((43, 130, 174), -1000, dtype=np.int16)
    y, x = np.indices(image.shape[1:])
    r = np.hypot(x - 66, np.maximum(y - 60, 0))
    wall = (y >= 20) & (r >= 45) & (r < 48)
    image[5:, wall] = 320
    image[14:18, 29:35, 18] = 1700  # exterior clip
    expected = np.zeros_like(image, dtype=bool)
    expected[7:32, 34:89, 48:77] = True
    expected[10:18, 45:50, 89:94] = True  # separate small fragment
    expected[15:20, 99:105, 62:70] = True  # immediately against the inside edge
    expected[:3, 30:36, 19:22] = True  # same XY as a rail, but not on these slices
    image[expected] = 900
    image[16:20, 89:99, 63:67] = 30  # connects soft tissue to the support
    return image, expected


class ScanSupportTest(unittest.TestCase):
    def test_cradle_on_source_grid(self):
        image, expected = scan()
        image.flags.writeable = False
        for turn in range(4):
            rotated = np.rot90(image, turn, axes=(1, 2))
            target = np.rot90(expected, turn, axes=(1, 2))
            for step in (1, 2, 3, 4):
                with self.subTest(turn=turn, step=step):
                    grid = np.s_[::step, ::step, ::step]
                    selection = rotated[grid] >= 226
                    selection.flags.writeable = False
                    np.testing.assert_array_equal(
                        exclude_scan_support(rotated, selection, step), target[grid])

    def test_classifier_partial_volume_edge(self):
        image, expected = scan()
        # Partial-volume selection on the outer rail. The same selection
        # on the interior and away from the support must be preserved.
        image[22, 34, [18, 22, 42]] = -640
        selection = image >= 226
        selection[22, 34, [18, 22, 42]] = True
        expected[22, 34, [22, 42]] = True
        np.testing.assert_array_equal(exclude_scan_support(image, selection), expected)

    def test_interpolated_edge_on_coarse_grid(self):
        image, expected = scan()
        # Shift the rail to x=20..22. Both samples are two native pixels
        # from the rail, but only x=18 is outside the support's cavity.
        image = np.roll(image, 1, axis=2)
        image[21, 33, [18, 24]] = -870
        grid = np.s_[::3, ::3, ::3]
        selection = image[grid] >= 226
        selection[7, 11, [6, 8]] = True
        result = exclude_scan_support(image, selection, 3)
        self.assertFalse(result[7, 11, 6])
        self.assertTrue(result[7, 11, 8])

    def test_never_expand_a_partial_selection(self):
        image, expected = scan()
        selection = image >= 300
        selection[:, ::2] = False
        np.testing.assert_array_equal(exclude_scan_support(image, selection), expected & selection)

    def test_sustained_soft_tissue_contact(self):
        image, expected = scan()
        image[7:32, 60:65, 22:48] = 30
        np.testing.assert_array_equal(exclude_scan_support(image, image >= 226), expected)

    def test_no_support_and_ambiguous_shapes(self):
        image, expected = scan()
        image[~expected] = -1000
        y, x = np.indices(image.shape[1:])
        r = np.hypot(x - 75, y - 65)
        for shape in ('none', 'closed ring', 'short arc', 'thick arc'):
            with self.subTest(shape=shape):
                volume = image.copy()
                if shape == 'closed ring':
                    volume[:, (r >= 49) & (r < 52)] = 350
                if shape == 'short arc':
                    volume[:7, (r >= 49) & (r < 52) & (y >= 65)] = 350
                if shape == 'thick arc':
                    volume[:, (r >= 40) & (r < 55) & (y >= 65)] = 350
                selection = volume >= 226
                np.testing.assert_array_equal(exclude_scan_support(volume, selection), selection)

    def test_legacy_flat_table(self):
        image = np.full((24, 80, 100), -1000, dtype=np.int16)
        image[:, 25:55, 34:66] = 650
        image[:, 62:65, 12:19] = 420
        expected = image >= 300
        image[:, 72:74, 5:96] = 380
        np.testing.assert_array_equal(exclude_scan_support(image, image >= 300), expected)


if __name__ == '__main__':
    unittest.main()
