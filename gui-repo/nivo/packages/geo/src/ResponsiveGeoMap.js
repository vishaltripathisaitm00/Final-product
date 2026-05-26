/*
 * This file is part of the nivo project.
 *
 * Copyright 2016-present, Raphaël Benitte.
 *
 * file that was distributed with this source code.
 */
import { ResponsiveWrapper } from '@nivo/core'
import GeoMap from './GeoMap'

const ResponsiveGeoMap = props => (
    <ResponsiveWrapper>
        {({ width, height }) => <GeoMap width={width} height={height} {...props} />}
    </ResponsiveWrapper>
)

export default ResponsiveGeoMap
