# The collision of the two earths

`src/multiverse/collision/smash.txt` holds how 8,508 pieces of two earths move when they hit each other.
It is made once, by hand, and does not have to be made again to build the site.

- `smash.c` works out the collision by smoothed particle hydrodynamics: pressure, shocks, heat and gravity between the pieces.
- `pack.py` groups the crust into slabs, throws the slabs outward once the shock has passed, keeps 16 moments and writes them as text. It needs NumPy and SciPy.

```sh
gcc -O3 -march=native -ffast-math -fopenmp smash.c -o smash -lm
./smash 0.115 3.0 17 4.2 169   # size of a piece, speed, angle in degrees, time, moments
python3 pack.py && cp smash.txt ../../src/multiverse/collision/
```
