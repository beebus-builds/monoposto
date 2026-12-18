# Kuiper T81: converted from Speed Dreams

- Source: https://forge.a-lec.org/speed-dreams/67gp-kuiper-t81/src/commit/141cc7a922238b3772c15dc4bfbd7d4eb4872f2d
- Authors: CHAD
- Licence: Free Art License 1.3, GNU GPL 2.0 or later
- Physics: a patch on the `bmw-m1-procar` model (chosen with --base).
- Sound: its own engine sample (GT3O.wav), resampled to Speed Dreams' pitch at each rpm of the bank (rpm scale 1.05: the sample's own pitch at 5457 rpm), at Speed Dreams' loudness on and off throttle

## Aero

Speed Dreams' downforce at rest height (N per (m/s)²): front 0.251, rear 0.396; drag 0.343.
Driven in the game's simulation after the fit: front 0.248, rear 0.387; drag 0.334.

## Driven headless

- Top speed 334 km/h, 0–100 km/h in 6.0 s, stopping from 100 km/h in 30.9 m.


## Mapping

| Speed Dreams | Profile | Value |
| --- | --- | --- |
| Car/mass | `config.chassis.totalMassKg` | 690 |
| Car/front-rear weight repartition | `config.chassis.frontWeightFraction` | 0.42 |
| Front Axle/xpos − Rear Axle/xpos | `config.chassis.wheelbase` | 2.485 |
| Front Left − Front Right Wheel/ypos | `config.chassis.trackWidthFront` | 1.46 |
| Rear Left − Rear Right Wheel/ypos | `config.chassis.trackWidthRear` | 1.48 |
| Car/GC height + ride heights (weighted by the front share) | `config.chassis.cgHeight` | 0.3195 |
| Car/mass, mass repartition coefficient, body length/width/height (simuv5's box) | `config.chassis.inertia` | {"roll":122.07,"pitch":551.19,"yaw":644.33} |
| Front wheels/mass | `config.chassis.unsprungMassFront` | 23.8 |
| Rear wheels/mass | `config.chassis.unsprungMassRear` | 25.1 |
| Front wheels/inertia + Front Axle/inertia ÷ 2 | `config.chassis.wheelInertiaFront` | 1.5048 |
| Rear wheels/inertia + Rear Axle/inertia ÷ 2 | `config.chassis.wheelInertiaRear` | 1.7328 |
| Steer/steer lock | `config.chassis.maxRoadWheelDeg` | 30 |
| Front wheels/camber (the garage's range, to hold it) | `frontCamberRange` | [-3.5,-1] |
| Rear wheels/camber (the garage's range, to hold it) | `rearCamberRange` | [-2.7,0] |
| Engine/data points (rpm, Tq): crank power = Tq × ω | `config.engine.powerCurve` | [42 points] |
| Engine/tickover | `config.engine.idleRpm` | 1000 |
| Engine/inertia | `config.engine.inertia` | 0.15 |
| Engine/brake linear coefficient × ω + brake coefficient × max torque | `config.engine.coastCurve` | [[0,0],[1900,31.997],[3800,46.521],[5700,61.046],[7600,75.57],[9500,90.095]] |
| Engine/turbo (the telemetry's boost; the torque curve already holds it) | `turbo` | false |
| Engine/fuel cons factor (at peak power) | `fuelLPerS1000Rpm` | 0.0027813 |
| Gearbox/gears/1…n/ratio | `config.gearbox.ratios` | [2.66,1.78,1.35,1.01,0.87] |
| Gearbox/gears/r/ratio | `config.gearbox.reverse` | 2 |
| Rear Differential/ratio | `config.gearbox.finalDrive` | 3.73 |
| Gearbox/gears/*/efficiency × the differential's efficiency | `config.gearbox.efficiency` | 0.92265 |
| Gearbox/shift time | `config.gearbox.shiftTimeS` | 0.15 |
| Gearbox/shift time | `config.gearbox.downshiftTimeS` | 0.15 |
| Gearbox/shift time (no drive through a change) | `config.gearbox.shiftTorqueFraction` | 0 |
| Engine/revs limiter | `config.gearbox.gears.redline_rpm` | 9500 |
| Engine/data points, Gearbox/gears (where the next gear pulls harder) | `config.gearbox.gears.upshift_rpm` | 9350 |
| the up-shift point × the mean gear step | `config.gearbox.gears.downshift_rpm` | 6770.8 |
| Engine/revs limiter (the base's share of it) | `config.gearbox.gears.brake_downshift_rpm` | 8777.2 |
| Engine/revs limiter, tickover (the base's bite as a share) | `config.clutch.biteRpm` | 1135.9 |
| Engine/revs limiter, tickover (the base's lock as a share) | `config.clutch.lockRpm` | 1600 |
| Rear Differential/type LIMITED SLIP, max slip bias | `config.differential.settings.power` | 0.35 |
| Rear Differential/type LIMITED SLIP, coast max slip bias | `config.differential.settings.coast` | 0 |
| Rear Differential/type LIMITED SLIP | `config.differential.settings.preload` | 0 |
| Brake System/max pressure × (disk diameter / 2 × piston area × mu) of a front and a rear wheel | `config.brakes.maxTorqueNm` | 2953.6 |
| Brake System/front-rear brake repartition and the discs (front wheel's share) | `config.brakes.front_bias` | 0.57975 |
| Front wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_GT3_Medium.front` | {"width":0.26,"radius":0.3101,"rimRadius":0.1905} |
| Rear wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_GT3_Medium.rear` | {"width":0.312,"radius":0.3309,"rimRadius":0.1905} |
| Wheels/mu × load factor at the base's Fz0 | `config.tyreCompounds.PhysicsTyreCompound_GT3_Medium.modelData.Dy0` | 0.99716 |
| Wheels/mu × load factor at the base's Fz0 | `config.tyreCompounds.PhysicsTyreCompound_GT3_Medium.modelData.Dx0` | 0.99716 |
| Wheels/load factor min/max, operating load (the load law's slope) | `config.tyreCompounds.PhysicsTyreCompound_GT3_Medium.modelData.lsExpY` | 0.65305 |
| Wheels/load factor min/max, operating load (the load law's slope) | `config.tyreCompounds.PhysicsTyreCompound_GT3_Medium.modelData.lsExpX` | 0.65305 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the magic formula's peak) | `config.tyreCompounds.PhysicsTyreCompound_GT3_Medium.modelData.friction_limit_angle` | 14.695 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the same peak slip both ways) | `config.tyreCompounds.PhysicsTyreCompound_GT3_Medium.modelData.slip_ratio_limit` | 0.25367 |
| the same peak slip both ways | `config.tyreCompounds.PhysicsTyreCompound_GT3_Medium.modelData.longStiffnessMult` | 1.0338 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_GT3_Medium.modelData.peakSlipLoadGain` | 0 |
| Front wheels/dynamic friction | `config.tyreCompounds.PhysicsTyreCompound_GT3_Medium.modelData.use_slip_falloff` | true |
| Front wheels/dynamic friction (the sliding force over the peak) | `config.tyreCompounds.PhysicsTyreCompound_GT3_Medium.modelData.falloff_level` | 0.55 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the curve at twice the peak) | `config.tyreCompounds.PhysicsTyreCompound_GT3_Medium.modelData.falloff_slope` | 0.4137 |
| Front wheels/stiffness (the slope at no slip) | `config.tyreCompounds.PhysicsTyreCompound_GT3_Medium.modelData.curveFullness` | 0.2238 |
| Rear wheels/stiffness, dynamic friction, elasticity factor | `config.tyreCompounds.PhysicsTyreCompound_GT3_Medium.rearOverride.modelData.friction_limit_angle` | 14.695 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_GT3_Medium.rearOverride.modelData.peakSlipLoadGain` | 0 |
| Rear wheels/stiffness, dynamic friction, elasticity factor | `config.tyreCompounds.PhysicsTyreCompound_GT3_Medium.rearOverride.modelData.slip_ratio_limit` | 0.25367 |
| Front wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_GT3_Intermediate.front` | {"width":0.26,"radius":0.3101,"rimRadius":0.1905} |
| Rear wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_GT3_Intermediate.rear` | {"width":0.312,"radius":0.3309,"rimRadius":0.1905} |
| Wheels/mu × load factor at the base's Fz0 | `config.tyreCompounds.PhysicsTyreCompound_GT3_Intermediate.modelData.Dy0` | 0.99716 |
| Wheels/mu × load factor at the base's Fz0 | `config.tyreCompounds.PhysicsTyreCompound_GT3_Intermediate.modelData.Dx0` | 0.99716 |
| Wheels/load factor min/max, operating load (the load law's slope) | `config.tyreCompounds.PhysicsTyreCompound_GT3_Intermediate.modelData.lsExpY` | 0.65305 |
| Wheels/load factor min/max, operating load (the load law's slope) | `config.tyreCompounds.PhysicsTyreCompound_GT3_Intermediate.modelData.lsExpX` | 0.65305 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the magic formula's peak) | `config.tyreCompounds.PhysicsTyreCompound_GT3_Intermediate.modelData.friction_limit_angle` | 14.695 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the same peak slip both ways) | `config.tyreCompounds.PhysicsTyreCompound_GT3_Intermediate.modelData.slip_ratio_limit` | 0.25367 |
| the same peak slip both ways | `config.tyreCompounds.PhysicsTyreCompound_GT3_Intermediate.modelData.longStiffnessMult` | 1.0338 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_GT3_Intermediate.modelData.peakSlipLoadGain` | 0 |
| Front wheels/dynamic friction | `config.tyreCompounds.PhysicsTyreCompound_GT3_Intermediate.modelData.use_slip_falloff` | true |
| Front wheels/dynamic friction (the sliding force over the peak) | `config.tyreCompounds.PhysicsTyreCompound_GT3_Intermediate.modelData.falloff_level` | 0.55 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the curve at twice the peak) | `config.tyreCompounds.PhysicsTyreCompound_GT3_Intermediate.modelData.falloff_slope` | 0.4137 |
| Front wheels/stiffness (the slope at no slip) | `config.tyreCompounds.PhysicsTyreCompound_GT3_Intermediate.modelData.curveFullness` | 0.2238 |
| Rear wheels/stiffness, dynamic friction, elasticity factor | `config.tyreCompounds.PhysicsTyreCompound_GT3_Intermediate.rearOverride.modelData.friction_limit_angle` | 14.695 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_GT3_Intermediate.rearOverride.modelData.peakSlipLoadGain` | 0 |
| Rear wheels/stiffness, dynamic friction, elasticity factor | `config.tyreCompounds.PhysicsTyreCompound_GT3_Intermediate.rearOverride.modelData.slip_ratio_limit` | 0.25367 |
| Front wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_GT3_Wet.front` | {"width":0.26,"radius":0.3101,"rimRadius":0.1905} |
| Rear wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_GT3_Wet.rear` | {"width":0.312,"radius":0.3309,"rimRadius":0.1905} |
| Wheels/mu × load factor at the base's Fz0 | `config.tyreCompounds.PhysicsTyreCompound_GT3_Wet.modelData.Dy0` | 0.99716 |
| Wheels/mu × load factor at the base's Fz0 | `config.tyreCompounds.PhysicsTyreCompound_GT3_Wet.modelData.Dx0` | 0.99716 |
| Wheels/load factor min/max, operating load (the load law's slope) | `config.tyreCompounds.PhysicsTyreCompound_GT3_Wet.modelData.lsExpY` | 0.65305 |
| Wheels/load factor min/max, operating load (the load law's slope) | `config.tyreCompounds.PhysicsTyreCompound_GT3_Wet.modelData.lsExpX` | 0.65305 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the magic formula's peak) | `config.tyreCompounds.PhysicsTyreCompound_GT3_Wet.modelData.friction_limit_angle` | 14.695 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the same peak slip both ways) | `config.tyreCompounds.PhysicsTyreCompound_GT3_Wet.modelData.slip_ratio_limit` | 0.25367 |
| the same peak slip both ways | `config.tyreCompounds.PhysicsTyreCompound_GT3_Wet.modelData.longStiffnessMult` | 1.0338 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_GT3_Wet.modelData.peakSlipLoadGain` | 0 |
| Front wheels/dynamic friction | `config.tyreCompounds.PhysicsTyreCompound_GT3_Wet.modelData.use_slip_falloff` | true |
| Front wheels/dynamic friction (the sliding force over the peak) | `config.tyreCompounds.PhysicsTyreCompound_GT3_Wet.modelData.falloff_level` | 0.55 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the curve at twice the peak) | `config.tyreCompounds.PhysicsTyreCompound_GT3_Wet.modelData.falloff_slope` | 0.4137 |
| Front wheels/stiffness (the slope at no slip) | `config.tyreCompounds.PhysicsTyreCompound_GT3_Wet.modelData.curveFullness` | 0.2238 |
| Rear wheels/stiffness, dynamic friction, elasticity factor | `config.tyreCompounds.PhysicsTyreCompound_GT3_Wet.rearOverride.modelData.friction_limit_angle` | 14.695 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_GT3_Wet.rearOverride.modelData.peakSlipLoadGain` | 0 |
| Rear wheels/stiffness, dynamic friction, elasticity factor | `config.tyreCompounds.PhysicsTyreCompound_GT3_Wet.rearOverride.modelData.slip_ratio_limit` | 0.25367 |
| Front suspensions/spring × bellcrank² (Speed Dreams' N/m) | `config.suspensions.front.springs.wheel_rate` | 35000 |
| Front suspensions (no helper spring) | `config.suspensions.front.springs.helper_rate` | 0 |
| Front Anti-Roll Bar/spring × the suspension's bellcrank | `config.suspensions.front.arb` | 30000 |
| Front wheels/camber | `config.suspensions.front.staticCamber` | -1 |
| Front wheels/ride height − Front suspensions/packers | `config.suspensions.front.bumpStop.range` | 0.08 |
| Front wheels/ride height (the base's second stop as far beyond) | `config.suspensions.front.bumpStop.hardStop.range` | 0.1333 |
| Front suspensions/suspension course − ride height | `config.suspensions.front.droopTravel` | 0.04 |
| Front suspensions/slow & fast bump & rebound × bellcrank² | `config.suspensions.dampers_controller.front.base` | {"slow_bump":3800,"slow_rebound":5600,"fast_bump":1550,"fast_rebound":2800} |
| Front suspensions/bump limit velocity ÷ bellcrank | `config.suspensions.dampers_controller.front.fastThresholdMs` | 0.2 |
| Front suspensions/rebound limit velocity ÷ bellcrank | `config.suspensions.dampers_controller.front.fastReboundThresholdMs` | 0.2 |
| (Speed Dreams' dampers are the corners' only: no heave damper) | `config.suspensions.dampers_controller.front.heave` | {"slow_bump":0,"slow_rebound":0,"fast_bump":0,"fast_rebound":0} |
| (Speed Dreams' dampers are the corners' only: no roll damper) | `config.suspensions.dampers_controller.front.roll` | {"slow_bump":0,"slow_rebound":0,"fast_bump":0,"fast_rebound":0} |
| (Speed Dreams' dampers are the corners' only: no pitch damper) | `config.suspensions.dampers_controller.front.pitch` | {"slow_bump":0,"slow_rebound":0,"fast_bump":0,"fast_rebound":0} |
| Rear suspensions/spring × bellcrank² (Speed Dreams' N/m) | `config.suspensions.rear.springs.wheel_rate` | 19000 |
| Rear suspensions (no helper spring) | `config.suspensions.rear.springs.helper_rate` | 0 |
| Rear Anti-Roll Bar/spring × the suspension's bellcrank | `config.suspensions.rear.arb` | 10000 |
| Rear wheels/camber | `config.suspensions.rear.staticCamber` | -1 |
| Rear wheels/ride height − Rear suspensions/packers | `config.suspensions.rear.bumpStop.range` | 0.105 |
| Rear wheels/ride height (the base's second stop as far beyond) | `config.suspensions.rear.bumpStop.hardStop.range` | 0.1852 |
| Rear suspensions/suspension course − ride height | `config.suspensions.rear.droopTravel` | 0.045 |
| Rear suspensions/slow & fast bump & rebound × bellcrank² | `config.suspensions.dampers_controller.rear.base` | {"slow_bump":2900,"slow_rebound":5600,"fast_bump":1500,"fast_rebound":2800} |
| Rear suspensions/bump limit velocity ÷ bellcrank | `config.suspensions.dampers_controller.rear.fastThresholdMs` | 0.2 |
| Rear suspensions/rebound limit velocity ÷ bellcrank | `config.suspensions.dampers_controller.rear.fastReboundThresholdMs` | 0.2 |
| (Speed Dreams' dampers are the corners' only: no heave damper) | `config.suspensions.dampers_controller.rear.heave` | {"slow_bump":0,"slow_rebound":0,"fast_bump":0,"fast_rebound":0} |
| (Speed Dreams' dampers are the corners' only: no roll damper) | `config.suspensions.dampers_controller.rear.roll` | {"slow_bump":0,"slow_rebound":0,"fast_bump":0,"fast_rebound":0} |
| (Speed Dreams' dampers are the corners' only: no pitch damper) | `config.suspensions.dampers_controller.rear.pitch` | {"slow_bump":0,"slow_rebound":0,"fast_bump":0,"fast_rebound":0} |
| Front wheels/ride height | `config.aero.front_target_height` | 0.08 |
| Rear wheels/ride height | `config.aero.rear_target_height` | 0.105 |
| Car/GC height (the floor is the reference plane) | `config.aero.floorOffsetY` | -0.225 |
| Car/GC height (the plank moves with the floor) | `config.aero.plank.y` | -0.2225 |
| Wheels/mu at the static loads (1.25 against the base's 1.45) | `padLateralMu` | 0.93117 |
| Wheels/mu at the static loads (the braking guide's grip) | `braking.lowG` | 0.92255 |

## Not carried

- Wheels/pressure, temperatures, hysteresis, wear, cooling factors: Speed Dreams' own heat and wear model; the base's tyre heat, wear and pressure model is kept
- Wheels/camber's grip term (1 + 0.05 sin(−18 × camber)): the base's camber model applies
- Brakes/inertia, Clutch/inertia, Drivetrain/inertia: unused or lost in simuv5
- Engine/turbo rpm, turbo factor, turbo lag, capacity, cylinders: unused by simuv5 (the sound's turbo only)
- Front & Rear Axle/roll center height: unused by simuv5 (its roll centre is the ground); the base's suspension geometry is kept
- Car/fuel tank, initial fuel: the base's fuel model and tank
- Features/enable abs, enable tcl, enable esp: the base's driver aids
