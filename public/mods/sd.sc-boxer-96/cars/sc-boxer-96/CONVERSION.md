# Boxer 96: converted from Speed Dreams

- Source: https://forge.a-lec.org/speed-dreams/sc-boxer-96/src/commit/fb04fe05abed87b148ea70e1a1d2af8a7bf2fb9c
- Authors: Eric Espie, Jean-Christophe Durieu, Olaf Sassnick, Bernhard Wymann, Jean-Philippe Meuret, W.E.C, Eckhard M. Jäger, Olaf Assnick, Eckhard M. Jaeger
- Licence: Free Art License 1.3, GNU GPL 2.0 or later; the shared wheel wheel0.acc: FAL-1.3 (Speed Dreams' default for its data)
- Physics: a patch on the `vw-scirocco-gtx` model (its category Supercars is road (vw-scirocco-gtx or liana); nearest in mass, power and weight split).
- Sound: its own engine sample (996.wav), resampled to Speed Dreams' pitch at each rpm of the bank (rpm scale 0.83: the sample's own pitch at 6903 rpm), at Speed Dreams' loudness on and off throttle

## Aero

Speed Dreams' downforce at rest height (N per (m/s)²): front 0.676, rear 0.895; drag 0.684.
Driven in the game's simulation after the fit: front 0.669, rear 0.882; drag 0.665.

## Driven headless

- Top speed 271 km/h, 0–100 km/h in 4.4 s, stopping from 100 km/h in 48.6 m.


## Mapping

| Speed Dreams | Profile | Value |
| --- | --- | --- |
| Car/mass | `config.chassis.totalMassKg` | 1265 |
| Car/front-rear weight repartition | `config.chassis.frontWeightFraction` | 0.43 |
| Front Axle/xpos − Rear Axle/xpos | `config.chassis.wheelbase` | 2.37 |
| Front Left − Front Right Wheel/ypos | `config.chassis.trackWidthFront` | 1.58 |
| Rear Left − Rear Right Wheel/ypos | `config.chassis.trackWidthRear` | 1.54 |
| Car/GC height + ride heights (weighted by the front share) | `config.chassis.cgHeight` | 0.405 |
| Car/mass, mass repartition coefficient, body length/width/height (simuv5's box) | `config.chassis.inertia` | {"roll":247.88,"pitch":1098.2,"yaw":1204.7} |
| Front wheels/inertia + Front Axle/inertia ÷ 2 | `config.chassis.wheelInertiaFront` | 1.2856 |
| Rear wheels/inertia + Rear Axle/inertia ÷ 2 | `config.chassis.wheelInertiaRear` | 1.709 |
| Steer/steer lock | `config.chassis.maxRoadWheelDeg` | 45 |
| Front wheels/camber (the garage's range, to hold it) | `frontCamberRange` | [-3,0] |
| Rear wheels/camber (the garage's range, to hold it) | `rearCamberRange` | [-2,0] |
| Engine/data points (rpm, Tq): crank power = Tq × ω | `config.engine.powerCurve` | [21 points] |
| Engine/tickover | `config.engine.idleRpm` | 900 |
| Engine/inertia | `config.engine.inertia` | 0.15 |
| Engine/brake linear coefficient × ω + brake coefficient × max torque | `config.engine.coastCurve` | [[0,0],[1700,17.881],[3400,23.221],[5100,28.562],[6800,33.903],[8500,39.243]] |
| Engine/turbo (the telemetry's boost; the torque curve already holds it) | `turbo` | true |
| Engine/fuel cons factor (at peak power) | `fuelLPerS1000Rpm` | 0.0046134 |
| Gearbox/gears/1…n/ratio | `config.gearbox.ratios` | [2.96,1.9,1.4,1.1,0.91,0.8] |
| Gearbox/gears/r/ratio | `config.gearbox.reverse` | 2 |
| Rear Differential/ratio | `config.gearbox.finalDrive` | 4.5 |
| Gearbox/gears/*/efficiency × the differential's efficiency | `config.gearbox.efficiency` | 1 |
| Gearbox/shift time | `config.gearbox.shiftTimeS` | 0.4 |
| Gearbox/shift time | `config.gearbox.downshiftTimeS` | 0.4 |
| Gearbox/shift time (no drive through a change) | `config.gearbox.shiftTorqueFraction` | 0 |
| Engine/revs limiter | `config.gearbox.gears.redline_rpm` | 8500 |
| Engine/data points, Gearbox/gears (where the next gear pulls harder) | `config.gearbox.gears.upshift_rpm` | 8350 |
| the up-shift point × the mean gear step | `config.gearbox.gears.downshift_rpm` | 6127.6 |
| Engine/revs limiter (the base's share of it) | `config.gearbox.gears.brake_downshift_rpm` | 6800 |
| Engine/revs limiter, tickover (the base's bite as a share) | `config.clutch.biteRpm` | 1246.7 |
| Engine/revs limiter, tickover (the base's lock as a share) | `config.clutch.lockRpm` | 1926.7 |
| Engine/data points (1.5 × its maximum torque) | `config.clutch.maxTorqueNm` | 627 |
| Drivetrain/type RWD | `config.drivenAxle` | "rear" |
| Rear Differential/type LIMITED SLIP, max slip bias | `config.differential.settings.power` | 0.5 |
| Rear Differential/type LIMITED SLIP, coast max slip bias | `config.differential.settings.coast` | 0 |
| Rear Differential/type LIMITED SLIP | `config.differential.settings.preload` | 0 |
| Brake System/max pressure × (disk diameter / 2 × piston area × mu) of a front and a rear wheel | `config.brakes.maxTorqueNm` | 3741.1 |
| Brake System/front-rear brake repartition and the discs (front wheel's share) | `config.brakes.front_bias` | 0.8 |
| Front wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_Road_Street.front` | {"width":0.255,"radius":0.3179,"rimRadius":0.2159} |
| Rear wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_Road_Street.rear` | {"width":0.3,"radius":0.3306,"rimRadius":0.2286} |
| Wheels/mu × load factor (operating load, load factor min/max) | `config.tyreCompounds.PhysicsTyreCompound_Road_Street.modelData.dyCurve` | [13 points] |
| Wheels/mu × load factor (the same both ways in Speed Dreams) | `config.tyreCompounds.PhysicsTyreCompound_Road_Street.modelData.dxCurve` | [13 points] |
| Front wheels/stiffness, dynamic friction, elasticity factor (the magic formula's peak) | `config.tyreCompounds.PhysicsTyreCompound_Road_Street.modelData.friction_limit_angle` | 15.16 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the same peak slip both ways) | `config.tyreCompounds.PhysicsTyreCompound_Road_Street.modelData.slip_ratio_limit` | 0.26152 |
| the same peak slip both ways | `config.tyreCompounds.PhysicsTyreCompound_Road_Street.modelData.longStiffnessMult` | 1.0361 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_Road_Street.modelData.peakSlipLoadGain` | 0 |
| Front wheels/dynamic friction | `config.tyreCompounds.PhysicsTyreCompound_Road_Street.modelData.use_slip_falloff` | true |
| Front wheels/dynamic friction (the sliding force over the peak) | `config.tyreCompounds.PhysicsTyreCompound_Road_Street.modelData.falloff_level` | 0.5 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the curve at twice the peak) | `config.tyreCompounds.PhysicsTyreCompound_Road_Street.modelData.falloff_slope` | 0.21315 |
| Front wheels/stiffness (the slope at no slip) | `config.tyreCompounds.PhysicsTyreCompound_Road_Street.modelData.curveFullness` | 0.44506 |
| Front suspensions/spring × bellcrank² (Speed Dreams' N/m) | `config.suspensions.front.springs.wheel_rate` | 67000 |
| Front suspensions (no helper spring) | `config.suspensions.front.springs.helper_rate` | 0 |
| Front Anti-Roll Bar/spring × the suspension's bellcrank | `config.suspensions.front.arb` | 0 |
| Front wheels/camber | `config.suspensions.front.staticCamber` | -2 |
| Front wheels/ride height − Front suspensions/packers | `config.suspensions.front.bumpStop.range` | 0.105 |
| Front wheels/ride height (the base's second stop as far beyond) | `config.suspensions.front.bumpStop.hardStop.range` | 0.1772 |
| Front suspensions/suspension course − ride height | `config.suspensions.front.droopTravel` | 0.045 |
| Front suspensions/slow & fast bump & rebound × bellcrank² | `config.suspensions.dampers_controller.front.base` | {"slow_bump":9980,"slow_rebound":7940,"fast_bump":12000,"fast_rebound":8490} |
| Front suspensions/bump limit velocity ÷ bellcrank | `config.suspensions.dampers_controller.front.fastThresholdMs` | 0.22 |
| Front suspensions/rebound limit velocity ÷ bellcrank | `config.suspensions.dampers_controller.front.fastReboundThresholdMs` | 0.22 |
| (Speed Dreams' dampers are the corners' only: no heave damper) | `config.suspensions.dampers_controller.front.heave` | {"slow_bump":0,"slow_rebound":0,"fast_bump":0,"fast_rebound":0} |
| (Speed Dreams' dampers are the corners' only: no roll damper) | `config.suspensions.dampers_controller.front.roll` | {"slow_bump":0,"slow_rebound":0,"fast_bump":0,"fast_rebound":0} |
| (Speed Dreams' dampers are the corners' only: no pitch damper) | `config.suspensions.dampers_controller.front.pitch` | {"slow_bump":0,"slow_rebound":0,"fast_bump":0,"fast_rebound":0} |
| Rear suspensions/spring × bellcrank² (Speed Dreams' N/m) | `config.suspensions.rear.springs.wheel_rate` | 71000 |
| Rear suspensions (no helper spring) | `config.suspensions.rear.springs.helper_rate` | 0 |
| Rear Anti-Roll Bar/spring × the suspension's bellcrank | `config.suspensions.rear.arb` | 0 |
| Rear wheels/camber | `config.suspensions.rear.staticCamber` | -2 |
| Rear wheels/ride height − Rear suspensions/packers | `config.suspensions.rear.bumpStop.range` | 0.105 |
| Rear wheels/ride height (the base's second stop as far beyond) | `config.suspensions.rear.bumpStop.hardStop.range` | 0.1952 |
| Rear suspensions/suspension course − ride height | `config.suspensions.rear.droopTravel` | 0.065 |
| Rear suspensions/slow & fast bump & rebound × bellcrank² | `config.suspensions.dampers_controller.rear.base` | {"slow_bump":10170,"slow_rebound":8700,"fast_bump":10410,"fast_rebound":9740} |
| Rear suspensions/bump limit velocity ÷ bellcrank | `config.suspensions.dampers_controller.rear.fastThresholdMs` | 0.21 |
| Rear suspensions/rebound limit velocity ÷ bellcrank | `config.suspensions.dampers_controller.rear.fastReboundThresholdMs` | 0.21 |
| (Speed Dreams' dampers are the corners' only: no heave damper) | `config.suspensions.dampers_controller.rear.heave` | {"slow_bump":0,"slow_rebound":0,"fast_bump":0,"fast_rebound":0} |
| (Speed Dreams' dampers are the corners' only: no roll damper) | `config.suspensions.dampers_controller.rear.roll` | {"slow_bump":0,"slow_rebound":0,"fast_bump":0,"fast_rebound":0} |
| (Speed Dreams' dampers are the corners' only: no pitch damper) | `config.suspensions.dampers_controller.rear.pitch` | {"slow_bump":0,"slow_rebound":0,"fast_bump":0,"fast_rebound":0} |
| Front wheels/ride height | `config.aero.front_target_height` | 0.105 |
| Rear wheels/ride height | `config.aero.rear_target_height` | 0.105 |
| Car/GC height (the floor is the reference plane) | `config.aero.floorOffsetY` | -0.3 |
| Wheels/mu at the static loads (1.35 against the base's 1.21) | `padLateralMu` | 1.0237 |
| Wheels/mu at the static loads (the braking guide's grip) | `braking.lowG` | 1.0571 |

## Not carried

- unsprung masses: the XML has no wheel mass (Speed Dreams' default is 20 kg); the base's kept
- Wheels/pressure, temperatures, hysteresis, wear, cooling factors: Speed Dreams' own heat and wear model; the base's tyre heat, wear and pressure model is kept
- Wheels/camber's grip term (1 + 0.05 sin(−18 × camber)): the base's camber model applies
- Brakes/inertia, Clutch/inertia, Drivetrain/inertia: unused or lost in simuv5
- Engine/turbo rpm, turbo factor, turbo lag, capacity, cylinders: unused by simuv5 (the sound's turbo only)
- Front & Rear Axle/roll center height: unused by simuv5 (its roll centre is the ground); the base's suspension geometry is kept
- Car/fuel tank, initial fuel: the base's fuel model and tank
- Features/enable abs, enable tcl, enable esp: the base's driver aids
