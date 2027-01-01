type Point = [f32; 2];

fn delta(a: Point, b: Point) -> Point {
    [a[0] - b[0], a[1] - b[1]]
}

fn vertex(i: usize) -> Point {
    [(i % 3) as f32 - 1., (i / 3) as f32 - 1.]
}

fn interpolate(a: Point, b: Point, c: Point, u: f32, v: f32) -> Point {
    [a[0] + u * b[0] + v * c[0], a[1] + u * b[1] + v * c[1]]
}

struct Triangle {
    origin: Point,
    inverse: [Point; 2],
    target: [Point; 3],
}

impl Triangle {
    fn new([a, b, c]: [Point; 3], [d, e, f]: [Point; 3]) -> Self {
        let [x, y] = delta(b, a);
        let [s, t] = delta(c, a);
        let det = x * t - y * s;
        Self {
            origin: a,
            inverse: [[t / det, -s / det], [-y / det, x / det]],
            target: [d, delta(e, d), delta(f, d)],
        }
    }

    #[inline]
    fn map(&self, p: Point) -> Option<Point> {
        let [x, y] = delta(p, self.origin);
        let [[a, b], [c, d]] = self.inverse;
        let u = a * x + b * y;
        let v = c * x + d * y;
        if u < -1e-6 || v < -1e-6 || u + v > 1.000001 {
            return None;
        }
        let [a, b, c] = self.target;
        Some(interpolate(a, b, c, u, v))
    }
}

pub struct Mesh {
    forward: [Triangle; 8],
    inverse: [Triangle; 8],
}

pub const SHIFT: f32 = 0.22;
impl Mesh {
    pub fn new(pins: [Point; 9]) -> Self {
        let moved = |i: usize| {
            let [x, y] = vertex(i);
            [x + SHIFT * pins[i][0], y + SHIFT * pins[i][1]]
        };
        let faces = [
            [0, 1, 4],
            [0, 4, 3],
            [1, 2, 4],
            [2, 5, 4],
            [3, 4, 6],
            [4, 7, 6],
            [4, 5, 8],
            [4, 8, 7],
        ];
        Self {
            forward: faces.map(|face| Triangle::new(face.map(vertex), face.map(moved))),
            inverse: faces.map(|face| Triangle::new(face.map(moved), face.map(vertex))),
        }
    }

    #[inline]
    pub fn source(&self, point: Point) -> Option<Point> {
        self.inverse.iter().find_map(|f| f.map(point))
    }

    #[inline]
    pub fn destination(&self, point: Point) -> Option<Point> {
        self.forward.iter().find_map(|f| f.map(point))
    }
}
